import Link from "next/link";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { createClientRecord } from "@/lib/clients/actions";
import { listClients } from "@/lib/clients/read";
import { formatRut } from "@/lib/rut";
import { ClientForm } from "./client-form";

export default async function ClientsPage() {
  // A convenience only: row level security checks the role again on every read and write.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const clients = await listClients(access.supabase);
  if (!clients) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="flex w-full max-w-4xl flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Clientes</CardTitle>
            <CardDescription>Organizaciones que piden transporte y sus sitios.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {clients.length === 0 ? (
              <p className="text-muted-foreground text-sm">Aún no hay clientes.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    {["Nombre", "RUT"].map((title) => (
                      <th key={title} scope="col" className="py-2 pr-4 font-medium">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {clients.map((client) => (
                    <tr key={client.id} className="border-t">
                      <td className="py-2 pr-4">
                        <Link href={`/ops/clients/${client.id}`} className="underline">
                          {client.name}
                        </Link>
                      </td>
                      <td className="py-2">{formatRut(client.rut)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Nuevo cliente</CardTitle>
          </CardHeader>
          <CardContent>
            <ClientForm action={createClientRecord} submit="Crear cliente" busy="Creando…" />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
