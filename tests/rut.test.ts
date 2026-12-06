import { describe, expect, it } from "vitest";
import { canonicalRut, formatRut, isValidRut } from "@/lib/rut";

// The same cases as supabase/tests/client_rut_test.sql: the database decides, this gives
// the message while typing, and both must agree.
const VALID: [string, string][] = [
  ["76000000-0", "76000000-0"],
  ["76.000.000-0", "76000000-0"],
  [" 76.000.000-0 ", "76000000-0"],
  ["12345678-5", "12345678-5"],
  ["12.345.678-5", "12345678-5"],
  ["1000000-9", "1000000-9"],
  ["1.000.000-9", "1000000-9"],
  ["7654321-6", "7654321-6"],
  ["99999999-9", "99999999-9"],
  ["20000003-K", "20000003-K"],
  ["20000003-k", "20000003-K"],
  ["20.000.003-k", "20000003-K"],
  ["7000004-0", "7000004-0"],
  ["7000013-K", "7000013-K"],
];

const INVALID = [
  "76000000-1",
  "76000000-K",
  "20000003-0",
  "12345678-4",
  "760000000",
  "76.000.000",
  "999999-9",
  "6000000-0",
  "100000000-9",
  // Right check digit, wrong length: only the length rule refuses these.
  "100000-4",
  "999999-K",
  "100000000-7",
  "999999999-6",
  "176000000-7",
  "76000000-00",
  "76000000-",
  "-0",
  "7600A000-0",
  "76-000-000-0",
  "76000000--0",
  "76000000-X",
  "76 000 000 - 0",
  "",
  "   ",
  "\t\n",
  "abc",
  "76000000-0; drop table clients",
  "٧٦٠٠٠٠٠٠-0",
];

describe("chilean RUT", () => {
  it.each(VALID)("accepts %s and stores %s", (given, canonical) => {
    expect(isValidRut(given)).toBe(true);
    expect(canonicalRut(given)).toBe(canonical);
  });

  it.each(INVALID)("rejects %j", (given) => {
    expect(isValidRut(given)).toBe(false);
    expect(canonicalRut(given)).toBeNull();
  });

  it.each([null, undefined, 76000000, {}])("rejects the non-text value %j", (given) => {
    expect(isValidRut(given as never)).toBe(false);
    expect(canonicalRut(given as never)).toBeNull();
  });

  it.each([
    ["76000000-0", "76.000.000-0"],
    ["12345678-5", "12.345.678-5"],
    ["1000000-9", "1.000.000-9"],
    ["20000003-K", "20.000.003-K"],
    ["76.000.000-0", "76.000.000-0"],
    ["20.000.003-k", "20.000.003-K"],
  ])("shows %s as %s", (given, shown) => {
    expect(formatRut(given)).toBe(shown);
  });

  it("shows an invalid value as it was written", () => {
    expect(formatRut("not a rut")).toBe("not a rut");
    expect(formatRut(null)).toBe("");
  });
});
