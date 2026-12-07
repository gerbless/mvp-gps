import Link from "next/link";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { createVehicle } from "@/lib/vehicles/actions";
import { kindLabel } from "@/lib/vehicles/kinds";
import { listVehicles } from "@/lib/vehicles/read";
import { VehicleForm } from "./vehicle-form";

export default async function VehiclesPage() {
  // A convenience only: row level security checks the role again on every read and write.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const vehicles = await listVehicles(access.supabase);
  if (!vehicles) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="flex w-full max-w-4xl flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Vehículos</CardTitle>
            <CardDescription>
              Camiones, tractos y semirremolques. Un vehículo no se borra: se desactiva.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {vehicles.length === 0 ? (
              <p className="text-muted-foreground text-sm">Aún no hay vehículos.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    {["Patente", "Tipo", "Estado"].map((title) => (
                      <th key={title} scope="col" className="py-2 pr-4 font-medium">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {vehicles.map((vehicle) => (
                    <tr key={vehicle.id} className="border-t">
                      <td className="py-2 pr-4">
                        <Link href={`/ops/vehicles/${vehicle.id}`} className="underline">
                          {vehicle.plate}
                        </Link>
                      </td>
                      <td className="py-2 pr-4">{kindLabel(vehicle.kind)}</td>
                      <td className="py-2">{vehicle.active ? "Activo" : "Inactivo"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Nuevo vehículo</CardTitle>
          </CardHeader>
          <CardContent>
            <VehicleForm action={createVehicle} submit="Crear vehículo" busy="Creando…" />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
