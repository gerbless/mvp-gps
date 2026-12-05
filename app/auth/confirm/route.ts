import { confirmAccessLink } from "@/lib/auth/confirm";

export async function GET(request: Request) {
  return confirmAccessLink(request);
}
