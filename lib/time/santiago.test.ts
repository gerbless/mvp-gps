import { describe, expect, it } from "vitest";
import { santiagoToUtc } from "./santiago";

describe("santiagoToUtc", () => {
  it.each([
    ["summer time (UTC-3)", "2026-12-10T09:30", "2026-12-10T12:30:00.000Z"],
    ["winter time (UTC-4)", "2026-07-10T09:30", "2026-07-10T13:30:00.000Z"],
    ["a late hour that changes the UTC day", "2026-12-10T23:45", "2026-12-11T02:45:00.000Z"],
    ["seconds", "2026-12-10T09:30:15", "2026-12-10T12:30:15.000Z"],
    ["midnight", "2026-12-10T00:00", "2026-12-10T03:00:00.000Z"],
  ])("converts %s", (_label, typed, utc) => {
    expect(santiagoToUtc(typed)?.toISOString()).toBe(utc);
  });

  it("converts the hours around the change to summer time", () => {
    // On 2026-09-06 the clock goes from 00:00 to 01:00.
    expect(santiagoToUtc("2026-09-05T23:59")?.toISOString()).toBe("2026-09-06T03:59:00.000Z");
    expect(santiagoToUtc("2026-09-06T01:00")?.toISOString()).toBe("2026-09-06T04:00:00.000Z");
  });

  it("converts the hours around the change to winter time", () => {
    // On 2026-04-04 the clock goes from 24:00 back to 23:00.
    expect(santiagoToUtc("2026-04-04T22:59")?.toISOString()).toBe("2026-04-05T01:59:00.000Z");
    expect(santiagoToUtc("2026-04-05T00:00")?.toISOString()).toBe("2026-04-05T04:00:00.000Z");
  });

  it("refuses an hour that the change to summer time skips", () => {
    expect(santiagoToUtc("2026-09-06T00:00")).toBeNull();
    expect(santiagoToUtc("2026-09-06T00:30")).toBeNull();
    expect(santiagoToUtc("2026-09-06T00:59")).toBeNull();
  });

  it("takes the first of an hour that happens twice", () => {
    expect(santiagoToUtc("2026-04-04T23:00")?.toISOString()).toBe("2026-04-05T02:00:00.000Z");
    expect(santiagoToUtc("2026-04-04T23:30")?.toISOString()).toBe("2026-04-05T02:30:00.000Z");
    expect(santiagoToUtc("2026-04-04T23:59")?.toISOString()).toBe("2026-04-05T02:59:00.000Z");
  });

  it.each([
    "",
    "   ",
    "tomorrow",
    "2026-12-10",
    "2026-12-10 09:30",
    "2026-12-10T9:30",
    "2026-13-10T09:30",
    "2026-12-32T09:30",
    "2026-02-30T09:30",
    "2025-02-29T09:30",
    "2026-12-10T24:00",
    "2026-12-10T09:60",
    "2026-12-10T09:30:60",
    "2026-12-10T09:30Z",
    "2026-12-10T09:30+03:00",
    "0000-12-10T09:30",
    "x2026-12-10T09:30",
    "2026-12-10T09:30x",
    "2026-12-10T09:30:",
  ])("refuses %j", (typed) => {
    expect(santiagoToUtc(typed)).toBeNull();
  });

  it("accepts a leap day", () => {
    expect(santiagoToUtc("2028-02-29T10:00")?.toISOString()).toBe("2028-02-29T13:00:00.000Z");
  });
});
