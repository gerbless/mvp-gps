// The states of a trip, in the order of its life, and how they are written.
export const TRIP_STATUSES = [
  "pendiente",
  "asignado",
  "aceptado",
  "en_origen",
  "en_transito",
  "en_destino",
  "entregado",
  "cerrado",
  "rechazado",
  "cancelado",
  "no_entregado",
] as const;

export type TripStatus = (typeof TRIP_STATUSES)[number];

const LABELS: Record<TripStatus, string> = {
  pendiente: "Pendiente",
  asignado: "Asignado",
  aceptado: "Aceptado",
  en_origen: "En origen",
  en_transito: "En tránsito",
  en_destino: "En destino",
  entregado: "Entregado",
  cerrado: "Cerrado",
  rechazado: "Rechazado",
  cancelado: "Cancelado",
  no_entregado: "No entregado",
};

export function isTripStatus(value: unknown): value is TripStatus {
  return typeof value === "string" && (TRIP_STATUSES as readonly string[]).includes(value);
}

// A state the app does not know is written as it came, so nothing is hidden.
export function tripStatusLabel(status: string) {
  return isTripStatus(status) ? LABELS[status] : status;
}
