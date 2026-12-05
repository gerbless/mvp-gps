import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signOut } from "@/lib/auth/actions";
import { createClient } from "@/lib/supabase/server";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>LogiTrack</CardTitle>
          <CardDescription>Gestión de transporte, evidencia y trazabilidad</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {/* Outside the session branch: during an outage the user cannot be read. */}
          {error === "signout" && (
            <p role="alert" className="text-destructive text-sm">
              No pudimos cerrar la sesión. Intenta de nuevo.
            </p>
          )}
          {user ? (
            <>
              <p className="text-muted-foreground text-sm">Sesión iniciada como {user.email}.</p>
              {notice === "password" && (
                <p role="status" className="text-sm">
                  Tu contraseña se actualizó.
                </p>
              )}
              <Link
                href="/auth/change-password"
                className={buttonVariants({ variant: "secondary" })}
              >
                Cambiar contraseña
              </Link>
              <form action={signOut} className="flex flex-col">
                <Button type="submit" variant="outline">
                  Cerrar sesión
                </Button>
              </form>
            </>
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
