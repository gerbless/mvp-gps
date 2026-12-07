import { notFound } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { RequestDetail } from "@/components/request-detail";
import { requireRole } from "@/lib/auth/guard";
import { approveRequest, rejectRequest } from "@/lib/requests/decide";
import { findRequest } from "@/lib/requests/read";

export default async function OpsRequestPage({ params }: { params: Promise<{ id: string }> }) {
  // A convenience only: row level security decides which requests are read.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { id } = await params;
  const request = await findRequest(access.supabase, id);
  if (request === null) {
    return <AuthUnavailable />;
  }
  if (!request) {
    notFound();
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <RequestDetail
        request={request}
        base="/ops/requests"
        showClient={true}
        decide={{ approve: approveRequest, reject: rejectRequest }}
      />
    </main>
  );
}
