import Link from "next/link";
import { ProfileSummary } from "@/components/profile-summary";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signOut } from "@/lib/auth/actions";
import { readProfile } from "@/lib/auth/profile";
import { readUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  const profile = user ? await readProfile(supabase, user.id) : null;

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>LogiTrack</CardTitle>
          <CardDescription>Gestión de transporte, evidencia y trazabilidad</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error === "signout" && (
            <p role="alert" className="text-destructive text-sm">
              No pudimos cerrar la sesión. Intenta de nuevo.
            </p>
          )}
          {unavailable && (
            <p role="alert" className="text-destructive text-sm">
              No pudimos conectar con el servicio. Vuelve a cargar esta página en unos minutos.
            </p>
          )}
          {user && (
            <>
              <p className="text-muted-foreground text-sm">Sesión iniciada como {user.email}.</p>
              {profile && <ProfileSummary result={profile} />}
              {notice === "password" && (
                <p role="status" className="text-sm">
                  Tu contraseña se actualizó.
                </p>
              )}
              {profile?.status === "ok" && profile.profile.role === "operaciones" && (
                <Link href="/ops/users/new" className={buttonVariants()}>
                  Dar de alta un usuario
                </Link>
              )}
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
