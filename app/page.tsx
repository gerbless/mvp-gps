import Link from "next/link";
import { redirect } from "next/navigation";
import { HomeNotices } from "@/components/home-notices";
import { ProfileSummary } from "@/components/profile-summary";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signOut } from "@/lib/auth/actions";
import { AREAS } from "@/lib/auth/areas";
import { readProfile } from "@/lib/auth/profile";
import { readUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  const profile = user ? await readProfile(supabase, user.id) : null;
  if (profile?.status === "ok") {
    // Only the known notices travel along, so nothing else from the address is repeated.
    const query = new URLSearchParams();
    if (error === "signout") query.set("error", error);
    if (notice === "password") query.set("notice", notice);
    redirect(`${AREAS[profile.profile.role].home}${query.size ? `?${query}` : ""}`);
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>LogiTrack</CardTitle>
          <CardDescription>Gestión de transporte, evidencia y trazabilidad</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <HomeNotices error={error} notice={notice} />
          {unavailable && (
            <p role="alert" className="text-destructive text-sm">
              No pudimos conectar con el servicio. Vuelve a cargar esta página en unos minutos.
            </p>
          )}
          {user && (
            <>
              <p className="text-muted-foreground text-sm">Sesión iniciada como {user.email}.</p>
              {profile && <ProfileSummary result={profile} />}
              <Link
                href="/auth/change-password"
                className={buttonVariants({ variant: "secondary" })}
              >
                Cambiar contraseña
              </Link>
            </>
          )}
          {/* An unreadable user still has a session, so signing out stays available. */}
          {user || unavailable ? (
            <form action={signOut} className="flex flex-col">
              <Button type="submit" variant="outline">
                Cerrar sesión
              </Button>
            </form>
          ) : (
            <Link href="/login" className={buttonVariants()}>
              Iniciar sesión
            </Link>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
