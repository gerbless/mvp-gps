import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/guard";
import { updateVehicle } from "@/lib/vehicles/actions";
import { kindLabel } from "@/lib/vehicles/kinds";
import { findVehicle } from "@/lib/vehicles/read";
import { ActiveForm } from "../active-form";
import { VehicleForm } from "../vehicle-form";

export default async function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { id } = await params;
  const vehicle = await findVehicle(access.supabase, id);
  if (vehicle === null) {
    return <AuthUnavailable />;
  }
  if (!vehicle) {
    notFound();
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="flex w-full max-w-4xl flex-col gap-6">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>{vehicle.plate}</CardTitle>
            <CardDescription>
              {kindLabel(vehicle.kind)} · {vehicle.active ? "Activo" : "Inactivo"}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <VehicleForm
              action={updateVehicle}
              vehicle={vehicle}
              submit="Guardar cambios"
              busy="Guardando…"
            />
            <ActiveForm id={vehicle.id} active={vehicle.active} />
            <Link href="/ops/vehicles" className="text-sm underline">
              Volver a la lista
            </Link>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
