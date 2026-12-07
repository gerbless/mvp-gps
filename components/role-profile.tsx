import { AuthUnavailable } from "@/components/auth-unavailable";
import { ProfileForm } from "@/components/profile-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AREAS } from "@/lib/auth/areas";
import { logAuthFailure } from "@/lib/auth/errors";
import { requireRole } from "@/lib/auth/guard";
import type { UserRole } from "@/lib/auth/profile";
import type { createClient } from "@/lib/supabase/server";
import { kindLabel } from "@/lib/vehicles/kinds";

type Client = Awaited<ReturnType<typeof createClient>>;
type Details = {
  full_name: string;
  phone: string | null;
  phone_verified_at: string | null;
  clients: { name: string } | null;
};
type Vehicle = { plate: string; kind: string };

// Both reads use the person's own session, so row level security applies.
async function readDetails(supabase: Client, userId: string) {
  const { data, error, status } = await supabase
    .from("profiles")
    .select("full_name, phone, phone_verified_at, clients(name)")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data) {
    logAuthFailure("read-profile-details", { name: error?.code, status });
    return null;
  }
  return data as unknown as Details;
}

// The vehicles the driver holds now, by plate. `undefined` means unreadable; an empty list means
// none assigned. Row level security already limits the rows to the driver's own.
async function readVehicles(supabase: Client, userId: string) {
  const { data, error, status } = await supabase
    .from("driver_vehicle_assignments")
    .select("vehicles(plate, kind)")
    .eq("driver_id", userId)
    .is("unassigned_at", null);
  if (error) {
    logAuthFailure("read-vehicle", { name: error.code, status });
    return undefined;
  }
  return (data as unknown as { vehicles: Vehicle | Vehicle[] | null }[])
    .map((row) => (Array.isArray(row.vehicles) ? row.vehicles[0] : row.vehicles))
    .filter((vehicle): vehicle is Vehicle => Boolean(vehicle))
    .sort((a, b) => a.plate.localeCompare(b.plate));
}

function Entry({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export async function roleProfile(role: UserRole) {
  const access = await requireRole(role);
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { supabase, user } = access;
  const [details, vehicles] = await Promise.all([
    readDetails(supabase, user.id),
    role === "conductor" ? readVehicles(supabase, user.id) : null,
  ]);
  if (!details || vehicles === undefined) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Mi perfil</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <dl className="flex flex-col gap-3">
            <Entry label="Email">{user.email}</Entry>
            <Entry label="Rol">{AREAS[role].label}</Entry>
            {role === "cliente" && <Entry label="Organización">{details.clients?.name}</Entry>}
            <Entry label="Estado del teléfono">
              {!details.phone
                ? "Sin teléfono registrado"
                : details.phone_verified_at
                  ? "Verificado"
                  : "Sin verificar"}
            </Entry>
            {role === "conductor" && (
              <Entry label="Vehículos asignados">
                {vehicles?.length
                  ? vehicles.map((vehicle) => (
                      <span key={vehicle.plate} className="block">
                        {vehicle.plate} · {kindLabel(vehicle.kind)}
                      </span>
                    ))
                  : "Sin vehículo asignado"}
              </Entry>
            )}
          </dl>
          <ProfileForm
            saved={{ fullName: details.full_name, phone: details.phone ?? "" }}
            phoneRequired={role === "conductor"}
          />
        </CardContent>
      </Card>
    </main>
  );
}
