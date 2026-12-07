import { randomUUID } from "node:crypto";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { RequestForm } from "@/components/request-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { listClients } from "@/lib/clients/read";
import { createRequest } from "@/lib/requests/actions";
import { listRequestSites } from "@/lib/requests/read";

export default async function NewOpsRequestPage() {
  // A convenience only: the database checks the role again on every call.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const [clients, sites] = await Promise.all([
    listClients(access.supabase),
    listRequestSites(access.supabase),
  ]);
  if (!clients || !sites) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 justify-center p-4 sm:p-6">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>Nueva solicitud</CardTitle>
          <CardDescription>
            Registra una solicitud de transporte a nombre de un cliente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RequestForm
            action={createRequest}
            initialKey={randomUUID()}
            sites={sites}
            clients={clients.map(({ id, name }) => ({ id, name }))}
          />
        </CardContent>
      </Card>
    </main>
  );
}
