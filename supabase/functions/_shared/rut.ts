// Chilean RUT rules (MVP-30). No imports, so the Edge Functions, the app and Vitest share this file.
// The database function canonical_rut is the authority; both must give the same answers.

// A body of 7 or 8 digits, a hyphen and a check digit (a digit or K), by modulus 11.
// Dots are ignored and spaces around the value too; k is read as K.
export function canonicalRut(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const cleaned = value.replace(/\./g, "").replace(/^ +| +$/g, "").toUpperCase();
  if (!/^[0-9]{7,8}-[0-9K]$/.test(cleaned)) {
    return null;
  }

  const [body, given] = cleaned.split("-");
  let total = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    total += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const digit = 11 - (total % 11);
  const expected = digit === 11 ? "0" : digit === 10 ? "K" : String(digit);
  return given === expected ? cleaned : null;
}

export function isValidRut(value: unknown): boolean {
  return canonicalRut(value) !== null;
}

// 76000000-0 as 76.000.000-0. A value that is not a RUT is shown as it was written.
export function formatRut(value: string | null | undefined): string {
  const canonical = canonicalRut(value);
  if (!canonical) {
    return value ?? "";
  }
  const [body, digit] = canonical.split("-");
  return `${body.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${digit}`;
}
