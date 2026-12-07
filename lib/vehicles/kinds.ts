// The kinds the database accepts (enum vehicle_kind), with what the screens call them.
export const VEHICLE_KINDS = [
  { value: "camion", label: "Camión" },
  { value: "tracto", label: "Tracto" },
  { value: "semirremolque", label: "Semirremolque" },
] as const;

export type VehicleKind = (typeof VEHICLE_KINDS)[number]["value"];

export function isVehicleKind(value: string): value is VehicleKind {
  return VEHICLE_KINDS.some((kind) => kind.value === value);
}

export function kindLabel(value: string) {
  return VEHICLE_KINDS.find((kind) => kind.value === value)?.label ?? value;
}
