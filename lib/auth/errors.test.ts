import { afterEach, describe, expect, it, vi } from "vitest";
import { reportServiceFailure } from "./errors";

const log = vi.spyOn(console, "error").mockImplementation(() => {});

afterEach(() => log.mockClear());

describe("reportServiceFailure", () => {
  it.each([
    { name: "AuthRetryableFetchError", status: 0 },
    { name: "AuthUnknownError" },
    { name: "AuthApiError", status: 429 },
    { name: "AuthApiError", status: 503 },
  ])("recognises and logs a service failure (%j)", (error) => {
    expect(reportServiceFailure("sign-in", error)).toBe(true);
    expect(log).toHaveBeenCalledWith("Auth service failure", {
      operation: "sign-in",
      name: error.name,
      status: error.status,
    });
  });

  it("stays quiet about the person's own mistakes", () => {
    expect(reportServiceFailure("sign-in", { name: "AuthApiError", status: 400 })).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });

  it("never logs the message, which may carry personal data", () => {
    const error = { name: "AuthApiError", status: 500, message: "ana@example.com" };

    reportServiceFailure("sign-in", error);

    expect(JSON.stringify(log.mock.calls)).not.toContain("ana@example.com");
  });
});
