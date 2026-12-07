import { describe, expect, it } from "vitest";
import { REQUEST_STATUSES, isRequestStatus, statusFilter, statusLabel } from "./status";

describe("request statuses", () => {
  it("lists the six states in the order of a request's life", () => {
    expect(REQUEST_STATUSES).toEqual([
      "enviada",
      "aprobada",
      "rechazada",
      "en_ejecucion",
      "completada",
      "cancelada",
    ]);
  });

  it.each([
    ["enviada", "Enviada"],
    ["aprobada", "Aprobada"],
    ["rechazada", "Rechazada"],
    ["en_ejecucion", "En ejecución"],
    ["completada", "Completada"],
    ["cancelada", "Cancelada"],
  ])("writes %s as %s", (status, label) => {
    expect(statusLabel(status)).toBe(label);
  });

  it("writes a state it does not know as it came", () => {
    expect(statusLabel("archivada")).toBe("archivada");
  });
});

describe("isRequestStatus", () => {
  it.each(REQUEST_STATUSES)("accepts %s", (status) => {
    expect(isRequestStatus(status)).toBe(true);
  });

  it.each([
    "",
    "Enviada",
    "ENVIADA",
    "enviada ",
    "toString",
    "__proto__",
    "constructor",
    undefined,
    null,
    7,
  ])("refuses %j", (value) => {
    expect(isRequestStatus(value)).toBe(false);
  });
});

describe("statusFilter", () => {
  it("is the state asked for", () => {
    expect(statusFilter("aprobada")).toBe("aprobada");
  });

  it("is nothing when there is no filter or it is not a state", () => {
    expect(statusFilter(undefined)).toBeUndefined();
    expect(statusFilter("")).toBeUndefined();
    expect(statusFilter("cualquiera")).toBeUndefined();
  });

  it("uses the first value when the filter is repeated", () => {
    expect(statusFilter(["rechazada", "aprobada"])).toBe("rechazada");
    expect(statusFilter(["cualquiera", "aprobada"])).toBeUndefined();
    expect(statusFilter([])).toBeUndefined();
  });
});
