import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function AuthUnavailable() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Servicio no disponible</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="text-destructive text-sm">
            No pudimos conectar con el servicio. Vuelve a cargar esta página en unos minutos.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
