import { AuthUnavailable } from "@/components/auth-unavailable";
import { RequestList } from "@/components/request-list";
import { requireRole } from "@/lib/auth/guard";
import { listRequests } from "@/lib/requests/read";
import { statusFilter } from "@/lib/requests/status";

export default async function ClientRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string | string[] }>;
}) {
  // A convenience only: row level security decides which requests are read.
  const access = await requireRole("cliente");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const status = statusFilter((await searchParams).estado);
  const requests = await listRequests(access.supabase, status);
  if (!requests) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="flex w-full max-w-4xl flex-col gap-6">
        <RequestList
          requests={requests}
          base="/cliente/requests"
          status={status}
          showClient={false}
        />
      </div>
    </main>
  );
}
