import { describe, expect, it } from "vitest";
import { TRIP_STATUSES, isTripStatus, tripStatusLabel } from "./status";

describe("trip statuses", () => {
  it("lists the eleven states in the order of a trip's life", () => {
    expect(TRIP_STATUSES).toEqual([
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
    ]);
  });

  it.each([
    ["pendiente", "Pendiente"],
    ["asignado", "Asignado"],
    ["aceptado", "Aceptado"],
    ["en_origen", "En origen"],
    ["en_transito", "En tránsito"],
    ["en_destino", "En destino"],
    ["entregado", "Entregado"],
    ["cerrado", "Cerrado"],
    ["rechazado", "Rechazado"],
    ["cancelado", "Cancelado"],
    ["no_entregado", "No entregado"],
  ])("writes %s as %s", (status, label) => {
    expect(tripStatusLabel(status)).toBe(label);
  });

  it("writes a state it does not know as it came", () => {
    expect(tripStatusLabel("en_revision")).toBe("en_revision");
    expect(tripStatusLabel("")).toBe("");
  });

  it("knows its own states and nothing else", () => {
    expect(isTripStatus("pendiente")).toBe(true);
    expect(isTripStatus("enviada")).toBe(false);
    expect(isTripStatus(undefined)).toBe(false);
    expect(isTripStatus(3)).toBe(false);
  });
});
