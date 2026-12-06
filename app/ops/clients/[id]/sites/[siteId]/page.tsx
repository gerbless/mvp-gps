import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { updateSite } from "@/lib/clients/actions";
import { findClient, findSite } from "@/lib/clients/read";
import { SiteForm } from "../../../site-form";

export default async function SitePage({
  params,
}: {
  params: Promise<{ id: string; siteId: string }>;
}) {
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { id, siteId } = await params;
  const client = await findClient(access.supabase, id);
  if (client === null) {
    return <AuthUnavailable />;
  }
  if (!client) {
    notFound();
  }
  const site = await findSite(access.supabase, client.id, siteId);
  if (site === null) {
    return <AuthUnavailable />;
  }
  if (!site) {
    notFound();
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{site.name}</CardTitle>
          <CardDescription>Sitio de {client.name}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <SiteForm
            action={updateSite}
            clientId={client.id}
            site={site}
            submit="Guardar cambios"
            busy="Guardando…"
          />
          <Link href={`/ops/clients/${client.id}`} className="text-sm underline">
            Volver al cliente
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
