import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>LogiTrack</CardTitle>
          <CardDescription>Gestión de transporte, evidencia y trazabilidad</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm">
            La aplicación base está en funcionamiento.
          </p>
          <Button disabled>Iniciar sesión (próximamente)</Button>
        </CardContent>
      </Card>
    </main>
  );
}
