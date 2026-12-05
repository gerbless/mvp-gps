import type { NextRequest } from "next/server";
import { updateSession } from "./lib/supabase/proxy";

// Only renews the session. Access is decided by each page guard and by row level security.
export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // `/auth/confirm` creates its own session from the invitation link; renewing an older one
  // in the same response could overwrite it. Static files carry no session.
  matcher: [
    "/((?!_next/static|_next/image|auth/confirm|.*\\.(?:ico|svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
