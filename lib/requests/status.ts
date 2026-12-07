// The states of a transport request, in the order of its life, and how they are written.
export const REQUEST_STATUSES = [
  "enviada",
  "aprobada",
  "rechazada",
  "en_ejecucion",
  "completada",
  "cancelada",
] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

const LABELS: Record<RequestStatus, string> = {
  enviada: "Enviada",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
  en_ejecucion: "En ejecución",
  completada: "Completada",
  cancelada: "Cancelada",
};

export function isRequestStatus(value: unknown): value is RequestStatus {
  return typeof value === "string" && (REQUEST_STATUSES as readonly string[]).includes(value);
}

// A state the app does not know is written as it came, so nothing is hidden.
export function statusLabel(status: string) {
  return isRequestStatus(status) ? LABELS[status] : status;
}

// The state a list is filtered by, from the `?estado=` of the address. A repeated value uses the
// first one, and anything that is not a state means no filter.
export function statusFilter(value: string | string[] | undefined): RequestStatus | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return isRequestStatus(first) ? first : undefined;
}
