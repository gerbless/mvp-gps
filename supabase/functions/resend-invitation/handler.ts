// Sends access again to someone who has not created a password yet (MVP-70). No platform
// imports here, so the rules are tested outside the Edge Runtime.
type Sent = "sent" | "rate_limited" | "changed";

export type ResendDeps = {
  findCaller(token: string): Promise<"operations" | "unauthenticated" | "forbidden">;
  // Null when there is no profile for that id.
  findAccess(
    userId: string,
  ): Promise<{ email: string; confirmed: boolean; password_chosen: boolean; active: boolean } | null>;
  // Auth only invites accounts whose email is not confirmed.
  invite(email: string): Promise<Sent>;
  sendPasswordLink(email: string): Promise<Sent>;
  log(operation: string, error: unknown): void;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function reply(status: number, body: object) {
  return Response.json(body, { status });
}

export async function handleResend(request: Request, deps: ResendDeps): Promise<Response> {
  if (request.method !== "POST") {
    return reply(405, { error: "method_not_allowed" });
  }
  const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) {
    return reply(401, { error: "unauthenticated" });
  }

  try {
    const caller = await deps.findCaller(token);
    if (caller !== "operations") {
      return reply(caller === "forbidden" ? 403 : 401, { error: caller });
    }

    const body = await request.json().catch(() => null);
    const userId = body?.userId;
    if (typeof userId !== "string" || !UUID.test(userId)) {
      return reply(422, { error: "invalid" });
    }

    const access = await deps.findAccess(userId);
    if (!access) {
      return reply(404, { error: "unknown_user" });
    }
    if (!access.active) {
      return reply(409, { error: "inactive" });
    }
    if (access.password_chosen) {
      return reply(409, { error: "already_activated" });
    }

    // An opened link confirms the email without the person having chosen a password.
    const sent = access.confirmed
      ? await deps.sendPasswordLink(access.email)
      : await deps.invite(access.email);
    if (sent !== "sent") {
      return reply(sent === "rate_limited" ? 429 : 409, { error: sent });
    }
    return reply(200, { ok: true });
  } catch (error) {
    deps.log("resend-invitation", error);
    return reply(503, { error: "unavailable" });
  }
}
