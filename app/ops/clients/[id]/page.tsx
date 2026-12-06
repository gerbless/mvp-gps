import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { createSite, updateClientRecord } from "@/lib/clients/actions";
import { findClient, listSites } from "@/lib/clients/read";
import { ClientForm } from "../client-form";
import { SiteForm } from "../site-form";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { id } = await params;
  const client = await findClient(access.supabase, id);
  if (client === null) {
    return <AuthUnavailable />;
  }
  if (!client) {
    notFound();
  }
  const sites = await listSites(access.supabase, client.id);
  if (!sites) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="flex w-full max-w-4xl flex-col gap-6">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>{client.name}</CardTitle>
            <CardDescription>Datos del cliente</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ClientForm
              action={updateClientRecord}
              client={client}
              submit="Guardar cambios"
              busy="Guardando…"
            />
            <Link href="/ops/clients" className="text-sm underline">
              Volver a la lista
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sitios</CardTitle>
            <CardDescription>Lugares de carga y descarga de {client.name}.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {sites.length === 0 ? (
              <p className="text-muted-foreground text-sm">Este cliente aún no tiene sitios.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    {["Nombre", "Dirección", "Coordenadas"].map((title) => (
                      <th key={title} scope="col" className="py-2 pr-4 font-medium">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sites.map((site) => (
                    <tr key={site.id} className="border-t">
                      <td className="py-2 pr-4">
                        <Link
                          href={`/ops/clients/${client.id}/sites/${site.id}`}
                          className="underline"
                        >
                          {site.name}
                        </Link>
                      </td>
                      <td className="py-2 pr-4">{site.address ?? "—"}</td>
                      <td className="py-2">
                        {site.lat === null || site.lng === null ? "—" : `${site.lat}, ${site.lng}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Nuevo sitio</CardTitle>
          </CardHeader>
          <CardContent>
            <SiteForm
              action={createSite}
              clientId={client.id}
              submit="Crear sitio"
              busy="Creando…"
            />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
