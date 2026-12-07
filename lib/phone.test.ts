import { describe, expect, it } from "vitest";
import { PHONE_PATTERN, isInternationalPhone, normalizePhone } from "./phone";

describe("normalizePhone", () => {
  it.each([
    ["9 1234 5678", "+56912345678"],
    ["912345678", "+56912345678"],
    ["56912345678", "+56912345678"],
    ["56 9 1234 5678", "+56912345678"],
    ["0056912345678", "+56912345678"],
    ["00 56 9 1234 5678", "+56912345678"],
    ["+56 (9) 1234-5678", "+56912345678"],
    ["+56.9.1234.5678", "+56912345678"],
    ["  +56912345678  ", "+56912345678"],
    ["+56912345678", "+56912345678"],
    ["+54 11 2345 6789", "+541123456789"],
    ["+1 (415) 555-2671", "+14155552671"],
  ])("turns %j into %j", (typed, sent) => {
    expect(normalizePhone(typed)).toBe(sent);
  });

  it.each([
    ["has letters", "llamar luego"],
    ["has letters among digits", "+56 9 1234 abcd"],
    ["is too short", "1234"],
    ["is a landline without a country", "2 2345 6789"],
    ["is a 9 digit number that does not start with 9", "812345678"],
    ["is a 10 digit number", "9123456789"],
    ["has a sign in the middle", "56+912345678"],
    ["has a single leading zero", "09 1234 5678"],
    ["is a Chilean landline with the country code", "56 2 2345 6789"],
  ])("sends a number that %s as it was typed", (_label, typed) => {
    expect(normalizePhone(typed)).toBe(typed);
  });

  it.each(["", "   "])("sends a blank value (%j) as empty", (typed) => {
    expect(normalizePhone(typed)).toBe("");
  });
});

describe("PHONE_PATTERN", () => {
  // The browser compiles a pattern with the `v` flag and anchors it to the whole value.
  const browser = new RegExp(`^(?:${PHONE_PATTERN})$`, "v");

  it.each([
    "9 1234 5678",
    "56912345678",
    "+56 (9) 1234-5678",
    "+56.9.1234.5678",
    "  +56912345678  ",
    "0056912345678",
  ])("lets the browser pass %j", (typed) => {
    expect(browser.test(typed)).toBe(true);
  });

  it("sets the length limits at 8 and 20 characters", () => {
    expect(browser.test("1".repeat(7))).toBe(false);
    expect(browser.test("1".repeat(8))).toBe(true);
    expect(browser.test("1".repeat(20))).toBe(true);
    expect(browser.test("1".repeat(21))).toBe(false);
  });

  it.each(["llamar luego", "+56 9 1234 abcd", "1234", "", "56#912345678"])(
    "makes the browser explain %j",
    (typed) => {
      expect(browser.test(typed)).toBe(false);
    },
  );
});

describe("isInternationalPhone", () => {
  it.each(["+56912345678", "+12345678", "+123456789012345"])("accepts %j", (typed) => {
    expect(isInternationalPhone(typed)).toBe(true);
  });

  it.each([
    "",
    "912345678",
    "+1234567",
    "+1234567890123456",
    "+056912345678",
    "+56 9 1234 5678",
    "+5691234567a",
    " +56912345678",
    "+56912345678\n",
  ])("refuses %j", (typed) => {
    expect(isInternationalPhone(typed)).toBe(false);
  });
});
