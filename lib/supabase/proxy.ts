import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isRejection, logAuthFailure } from "../auth/errors";
import { getSupabaseEnv } from "./env";

type Write = { name: string; value: string; options: CookieOptions };

const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;
// Pages that need a session. Their guards decide access: this list only chooses where an
// ended session is explained.
const PROTECTED = [
  "/ops",
  "/cliente",
  "/conductor",
  "/auth/change-password",
  "/auth/set-password",
];

const hasSession = (request: NextRequest) =>
  request.cookies.getAll().some(({ name, value }) => SESSION_COOKIE.test(name) && !!value);

const PATIENCE_MS = 5000;

// Every page waits for the proxy, and the page retries on its own afterwards. So Auth gets one
// bounded attempt here, body included: a failure is reported with a status the library does not
// retry.
const singleAttempt: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PATIENCE_MS);
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    if (response.status < 500) {
      const body = await response.arrayBuffer();
      return new Response(body.byteLength ? body : null, response);
    }
  } catch {
    // Unreachable or too slow: answered below.
  } finally {
    clearTimeout(timer);
  }
  return Response.json({ message: "Auth unavailable" }, { status: 429 });
};

// Server Components cannot write cookies, so an expired session is renewed before they run.
export async function updateSession(request: NextRequest) {
  if (!hasSession(request)) {
    return NextResponse.next({ request });
  }

  const writes = new Map<string, Write>();
  let cacheHeaders: Record<string, string> = {};
  const { url, anonKey } = getSupabaseEnv();
  const supabase = createServerClient(url, anonKey, {
    global: { fetch: singleAttempt },
    cookies: {
      // The library has to see what it already wrote during this request.
      getAll: () => {
        const cookies = new Map(request.cookies.getAll().map(({ name, value }) => [name, value]));
        for (const { name, value } of writes.values()) cookies.set(name, value);
        return [...cookies].map(([name, value]) => ({ name, value }));
      },
      setAll: (cookiesToSet, headers) => {
        for (const write of cookiesToSet) writes.set(write.name, write);
        cacheHeaders = { ...cacheHeaders, ...headers };
      },
    },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  // Only an explicit answer about the session ends it. A busy or misconfigured service does not.
  const failed = !user && !!error && !isRejection(error);
  if (failed) {
    logAuthFailure("refresh-session", error);
  }
  const changes = [...writes.values()];
  // A session that could not be checked is kept, even if the library gave up on it.
  if (!changes.length || (failed && changes.every(({ value }) => !value))) {
    return NextResponse.next({ request });
  }

  for (const { name, value } of changes) {
    if (value) request.cookies.set(name, value);
    else request.cookies.delete(name);
  }
  const { pathname } = request.nextUrl;
  const ended =
    !hasSession(request) &&
    (request.method === "GET" || request.method === "HEAD") &&
    PROTECTED.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  // A submitted form goes on to its action, which finds no session.
  const response = ended
    ? NextResponse.redirect(new URL("/login?error=expired", request.url))
    : NextResponse.next({ request });
  for (const { name, value, options } of changes) response.cookies.set(name, value, options);
  for (const [name, value] of Object.entries(cacheHeaders)) response.headers.set(name, value);
  return response;
}
