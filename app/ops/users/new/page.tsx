import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { logAuthFailure } from "@/lib/auth/errors";
import { readProfile } from "@/lib/auth/profile";
import { readUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import { OnboardForm } from "./onboard-form";

export default async function NewUserPage() {
  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return <AuthUnavailable />;
  }
  if (!user) {
    redirect("/login");
  }
  // A convenience only: the onboard-user function checks the caller again.
  const profile = await readProfile(supabase, user.id);
  if (profile.status === "unavailable") {
    return <AuthUnavailable />;
  }
  if (profile.status !== "ok" || profile.profile.role !== "operaciones") {
    redirect("/");
  }

  const organizations = await supabase.from("clients").select("id, name").order("name");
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
        <CardContent className="flex flex-col gap-4">
          <OnboardForm organizations={organizations.data} />
          <Link
            href="/"
            className="text-muted-foreground text-sm underline-offset-4 hover:underline"
          >
            Volver al inicio
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
