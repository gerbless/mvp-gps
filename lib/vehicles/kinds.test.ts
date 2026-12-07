import { describe, expect, it } from "vitest";
import { isVehicleKind, kindLabel } from "./kinds";

describe("vehicle kinds", () => {
  it.each([
    ["camion", "Camión"],
    ["tracto", "Tracto"],
    ["semirremolque", "Semirremolque"],
  ])("names %s as %s", (value, label) => {
    expect(isVehicleKind(value)).toBe(true);
    expect(kindLabel(value)).toBe(label);
  });

  it.each(["", "moto", "Camion", "camion "])("does not accept %j", (value) => {
    expect(isVehicleKind(value)).toBe(false);
  });

  it("shows a kind it does not know as it is, never as blank", () => {
    expect(kindLabel("remolque")).toBe("remolque");
  });
});
