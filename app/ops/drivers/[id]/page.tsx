import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { findDriver } from "@/lib/drivers/read";
import { userState } from "@/lib/users/list";
import { kindLabel } from "@/lib/vehicles/kinds";
import { AssignForm, RemoveForm } from "./vehicle-forms";

export default async function DriverPage({ params }: { params: Promise<{ id: string }> }) {
  // A convenience only: the database checks the role again on every read and change.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { id } = await params;
  const detail = await findDriver(access.supabase, id);
  if (detail === null) {
    return <AuthUnavailable />;
  }
  if (!detail) {
    notFound();
  }
  const { driver, held, assignable } = detail;

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="flex w-full max-w-4xl flex-col gap-6">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>{driver.full_name}</CardTitle>
            <CardDescription>
              {driver.phone ?? "Sin teléfono"} · {userState(driver)}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Vehículos</h2>
              {held.length === 0 ? (
                <p className="text-muted-foreground text-sm">Sin vehículo asignado</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {held.map((vehicle) => (
                    <li key={vehicle.id} className="flex items-start justify-between gap-4">
                      <span className="text-sm">
                        {vehicle.plate} · {kindLabel(vehicle.kind)}
                      </span>
                      <RemoveForm driverId={driver.id} vehicleId={vehicle.id} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Asignar un vehículo</h2>
              {assignable.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No hay vehículos activos para asignar.
                </p>
              ) : (
                <AssignForm driverId={driver.id} vehicles={assignable} />
              )}
            </section>
            <div className="flex gap-4 text-sm">
              <Link href={`/ops/users/${driver.id}`} className="underline">
                Editar cuenta
              </Link>
              <Link href="/ops/drivers" className="underline">
                Volver a la lista
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
