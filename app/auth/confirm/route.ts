import { confirmInvitation } from "@/lib/auth/confirm";

export async function GET(request: Request) {
  return confirmInvitation(request);
}
