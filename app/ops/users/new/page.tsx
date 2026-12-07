import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { logAuthFailure } from "@/lib/auth/errors";
import { requireRole } from "@/lib/auth/guard";
import { OnboardForm } from "./onboard-form";

const ROLES = ["cliente", "conductor", "operaciones"];

// The address may name a role (`?role=conductor`) so a screen can open the form with it chosen.
// It only sets the starting value of the selector: anything else is ignored, and the
// onboard-user function decides what is allowed.
async function initialRole(searchParams?: Promise<{ role?: string | string[] }>) {
  const role = (await searchParams)?.role;
  return typeof role === "string" && ROLES.includes(role) ? role : undefined;
}

export default async function NewUserPage({
  searchParams,
}: {
  searchParams?: Promise<{ role?: string | string[] }>;
} = {}) {
  // A convenience only: the onboard-user function checks the caller again.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }

  const role = await initialRole(searchParams);
  const organizations = await access.supabase.from("clients").select("id, name").order("name");
  if (organizations.error) {
    logAuthFailure("list-organizations", {
      name: organizations.error.code,
      status: organizations.status,
    });
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Dar de alta un usuario</CardTitle>
          <CardDescription>
            La persona recibirá una invitación para crear su contraseña.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OnboardForm organizations={organizations.data} role={role} />
        </CardContent>
      </Card>
    </main>
  );
}
