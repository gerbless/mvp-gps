import { describe, expect, it } from "vitest";
import { PLATE_PATTERN, normalizePlate } from "./plate";

describe("normalizePlate", () => {
  it.each([
    ["ab-1234", "AB-1234"],
    ["AB 1234", "AB 1234"],
    ["abcd12", "ABCD12"],
    ["  ab1234  ", "AB1234"],
    ["ab.12.34", "AB.12.34"],
    ["AB - 1234", "AB - 1234"],
    ["12345", "12345"],
    ["ABCD1234", "ABCD1234"],
    ["a-b-1-2-3", "A-B-1-2-3"],
  ])("accepts %j and keeps it as %j", (typed, saved) => {
    expect(normalizePlate(typed)).toBe(saved);
  });

  it.each([
    ["is blank", ""],
    ["is only spaces", "    "],
    ["has no letter or digit", " - . "],
    ["has 4 characters", "AB-12"],
    ["has 4 characters without separators", "A B 1 2"],
    ["has 9 characters", "ABCD-12345"],
    ["has a symbol", "AB#1234"],
    ["has an accent", "ÁB1234"],
    ["has an underscore", "AB_1234"],
    ["ends with a separator", "AB1234-"],
    ["starts with a separator", "-AB1234"],
    ["has a slash", "AB/1234"],
  ])("refuses a plate that %s", (_label, typed) => {
    expect(normalizePlate(typed)).toBeNull();
  });

  it("counts characters without the separators", () => {
    expect(normalizePlate("A.B.C.D")).toBeNull();
    expect(normalizePlate("A B C D")).toBeNull();
    expect(normalizePlate("A.B.C.D.E")).toBe("A.B.C.D.E");
    expect(normalizePlate("A-B-C-D-E")).toBe("A-B-C-D-E");
    expect(normalizePlate("A-B-C-D")).toBeNull();
    expect(normalizePlate("A-B-C-D-E-F-G-H")).toBe("A-B-C-D-E-F-G-H");
    expect(normalizePlate("A-B-C-D-E-F-G-H-I")).toBeNull();
  });
});

describe("PLATE_PATTERN", () => {
  // The browser compiles a pattern with the `v` flag and anchors it to the whole value.
  const browser = new RegExp(`^(?:${PLATE_PATTERN})$`, "v");

  it.each([
    "ab-1234",
    "AB 1234",
    "abcd12",
    "  ab1234  ",
    "ab.12.34",
    "AB - 1234",
    "12345",
    "ABCD1234",
    "AB1234-",
    "AB-12",
    "ABCD-12345",
    "AB#1234",
    "ÁB1234",
    "AB_1234",
    "-AB1234",
    "",
    "   ",
  ])("agrees with the server on %j", (typed) => {
    const server = normalizePlate(typed) !== null;
    // A trailing separator is trimmed by nobody: the server refuses it and so does the browser.
    expect(browser.test(typed)).toBe(server);
  });
});
