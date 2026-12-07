import { randomUUID } from "node:crypto";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { RequestForm } from "@/components/request-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { createRequest } from "@/lib/requests/actions";
import { listRequestSites } from "@/lib/requests/read";

export default async function NewClientRequestPage() {
  // A convenience only: the database checks the role and the organization again on every call.
  const access = await requireRole("cliente");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const sites = await listRequestSites(access.supabase);
  if (!sites) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 justify-center p-4 sm:p-6">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>Nueva solicitud</CardTitle>
          <CardDescription>
            Pide un transporte: de dónde sale la carga, a dónde va y a quién avisar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RequestForm action={createRequest} initialKey={randomUUID()} sites={sites} />
        </CardContent>
      </Card>
    </main>
  );
}
