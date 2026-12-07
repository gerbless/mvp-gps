import Link from "next/link";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { listDrivers } from "@/lib/drivers/read";
import { userState } from "@/lib/users/list";

export default async function DriversPage() {
  // A convenience only: the database checks the role again on every read.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const drivers = await listDrivers(access.supabase);
  if (!drivers) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="flex w-full max-w-4xl flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Conductores</CardTitle>
            <CardDescription>
              Cuentas con rol conductor y los vehículos que tienen ahora. Se dan de alta y se editan
              como cualquier usuario.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 overflow-x-auto">
            <Link href="/ops/users/new?role=conductor" className="text-sm underline">
              Nuevo conductor
            </Link>
            {drivers.length === 0 ? (
              <p className="text-muted-foreground text-sm">Aún no hay conductores.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    {["Nombre", "Teléfono", "Estado", "Vehículos"].map((title) => (
                      <th key={title} scope="col" className="py-2 pr-4 font-medium">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {drivers.map((driver) => (
                    <tr key={driver.id} className="border-t">
                      <td className="py-2 pr-4">
                        <Link href={`/ops/drivers/${driver.id}`} className="underline">
                          {driver.full_name}
                        </Link>
                      </td>
                      <td className="py-2 pr-4">{driver.phone ?? "—"}</td>
                      <td className="py-2 pr-4">{userState(driver)}</td>
                      <td className="py-2">
                        {driver.plates.length === 0 ? "Sin vehículo" : driver.plates.join(", ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
