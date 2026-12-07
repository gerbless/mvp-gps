// A plate is letters and digits, 5 to 8 of them, with spaces, dots or dashes between. That covers
// old and new Chilean plates, trailers and tolerance plates without imposing one exact shape.
const SHAPE = /^[A-Z0-9]+(?:[ .-]+[A-Z0-9]+)*$/;
const SEPARATORS = /[ .-]/g;
const MIN = 5;
const MAX = 8;

// The plate to save (trimmed, upper case, separators as typed), or null when it is not one.
export function normalizePlate(text: string) {
  const plate = text.trim().toUpperCase();
  if (!SHAPE.test(plate)) {
    return null;
  }
  const length = plate.replace(SEPARATORS, "").length;
  return length >= MIN && length <= MAX ? plate : null;
}

// The same rule for the browser's `pattern` attribute (compiled with the `v` flag, so a dash in a
// set is escaped). It only guides: the server checks again.
export const PLATE_PATTERN =
  "\\s*(?=(?:[A-Za-z0-9][ .\\-]*){5,8}$)[A-Za-z0-9]+(?:[ .\\-]+[A-Za-z0-9]+)*\\s*";
export const PLATE_HINT = "Ingresa de 5 a 8 letras o números, por ejemplo AB-1234 o ABCD12.";
