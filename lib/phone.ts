// Writes a phone the way people type it in Chile as an international number, which is what the
// database accepts. Anything it does not recognize goes through untouched, so the database rule and
// its message stay the authority: this never invents a number.
const NOISE = /[\s().-]/g;

export function normalizePhone(text: string) {
  if (text.trim() === "") {
    return "";
  }
  const compact = text.replace(NOISE, "");
  if (/^\+\d+$/.test(compact)) {
    return compact;
  }
  if (/^00\d+$/.test(compact)) {
    return `+${compact.slice(2)}`;
  }
  if (/^569\d{8}$/.test(compact)) {
    return `+${compact}`;
  }
  if (/^9\d{8}$/.test(compact)) {
    return `+56${compact}`;
  }
  return text;
}

// The shape the database accepts: a plus sign and 8 to 15 digits, the first one not zero.
export function isInternationalPhone(text: string) {
  return /^\+[1-9][0-9]{7,14}$/.test(text);
}

// The same shape check for the browser's `pattern` attribute (compiled with the `v` flag, so
// parentheses and the dash are escaped). It only guides: the server and the database check again.
export const PHONE_PATTERN = "[0-9+ \\(\\)\\-.]{8,20}";
export const PHONE_HINT = "Ingresa el teléfono con código de país, por ejemplo +56912345678.";
