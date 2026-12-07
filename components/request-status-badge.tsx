import { isRequestStatus, statusLabel, type RequestStatus } from "@/lib/requests/status";

const TONES: Record<RequestStatus, string> = {
  enviada: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  aprobada: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  rechazada: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  en_ejecucion: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  completada: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  cancelada: "bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200",
};

// The state of a request as written text with a soft color: the color is never the only signal.
export function RequestStatusBadge({ status }: { status: string }) {
  const tone = isRequestStatus(status) ? TONES[status] : "bg-muted text-foreground";
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>
      {statusLabel(status)}
    </span>
  );
}
