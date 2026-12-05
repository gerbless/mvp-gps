import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "./login-form";

const NOTICES = new Map([
  ["expired", "Tu sesión terminó. Vuelve a iniciar sesión."],
  [
    "signout",
    "Cerramos la sesión en este dispositivo, pero no pudimos confirmarlo con el servicio.",
  ],
  ["invite", "El enlace de invitación no es válido o ya venció. Pide una nueva invitación."],
  [
    "unavailable",
    "No pudimos validar la invitación. Vuelve a abrir el enlace del correo en unos minutos. Si el enlace aparece como no válido, pide ayuda a Operaciones.",
  ],
]);

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  const notice = typeof error === "string" ? NOTICES.get(error) : undefined;

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Iniciar sesión</CardTitle>
          <CardDescription>El acceso es solo por invitación.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {notice && (
            <p role="alert" className="text-destructive text-sm">
              {notice}
            </p>
          )}
          <LoginForm />
        </CardContent>
      </Card>
    </main>
  );
}
