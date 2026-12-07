import { describe, expect, it } from "vitest";
import { formatSantiago } from "./format";

describe("formatSantiago", () => {
  it.each([
    ["summer time (UTC-3)", "2026-12-10T12:30:00Z", "10-12-2026 09:30"],
    ["winter time (UTC-4)", "2026-07-10T13:30:00Z", "10-07-2026 09:30"],
    ["a late hour that changes the day", "2026-12-11T02:45:00Z", "10-12-2026 23:45"],
    ["midnight", "2026-12-10T03:00:00Z", "10-12-2026 00:00"],
    ["the hour after the change to summer time", "2026-09-06T04:00:00Z", "06-09-2026 01:00"],
    ["the first of a repeated hour", "2026-04-05T02:30:00Z", "04-04-2026 23:30"],
    ["the second of a repeated hour", "2026-04-05T03:30:00Z", "04-04-2026 23:30"],
    ["a single digit day and month", "2026-01-05T15:05:00Z", "05-01-2026 12:05"],
  ])("writes %s", (_label, instant, text) => {
    expect(formatSantiago(instant)).toBe(text);
  });

  it("accepts a date", () => {
    expect(formatSantiago(new Date("2026-12-10T12:30:00Z"))).toBe("10-12-2026 09:30");
  });

  it("accepts the timestamp the database sends, with an offset", () => {
    expect(formatSantiago("2026-12-10T12:30:00+00:00")).toBe("10-12-2026 09:30");
  });

  it.each(["", "tomorrow", "2026-13-40T00:00:00Z"])("is empty for %j", (value) => {
    expect(formatSantiago(value)).toBe("");
  });
});
