import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmInvitation } from "./confirm";

const verifyOtp = vi.hoisted(() => vi.fn());

vi.mock("../supabase/server", () => ({ createClient: async () => ({ auth: { verifyOtp } }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const open = (query: string) =>
  confirmInvitation(new Request(`http://127.0.0.1:3000/auth/confirm${query}`));

const INVALID = "redirect:/login?error=invite";
const UNAVAILABLE = "redirect:/login?error=unavailable";

afterEach(() => vi.resetAllMocks());

describe("confirmInvitation", () => {
  it("logs a thrown failure without its message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    verifyOtp.mockRejectedValue(new TypeError("ana@example.com"));

    await expect(open("?token_hash=abc&type=invite")).rejects.toThrow(UNAVAILABLE);
    expect(log.mock.calls).toEqual([
      ["Auth service failure", { operation: "confirm-invitation", name: "TypeError" }],
    ]);
    log.mockRestore();
  });

  it("verifies a valid invitation and asks for a password", async () => {
    verifyOtp.mockResolvedValue({ error: null });

    await expect(open("?token_hash=abc&type=invite")).rejects.toThrow(
      "redirect:/auth/set-password",
    );
    expect(verifyOtp).toHaveBeenCalledWith({ type: "invite", token_hash: "abc" });
  });

  it("rejects an expired or used link", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });

    await expect(open("?token_hash=abc&type=invite")).rejects.toThrow(INVALID);
  });

  it("keeps the link usable when the service answers with a failure", async () => {
    verifyOtp.mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 503 } });

    await expect(open("?token_hash=abc&type=invite")).rejects.toThrow(UNAVAILABLE);
  });

  it("handles a rejected request", async () => {
    verifyOtp.mockRejectedValue(new TypeError("fetch failed"));

    await expect(open("?token_hash=abc&type=invite")).rejects.toThrow(UNAVAILABLE);
  });

  it.each(["", "?type=invite", "?token_hash=abc", "?token_hash=abc&type=recovery"])(
    "rejects %j without calling Supabase",
    async (query) => {
      await expect(open(query)).rejects.toThrow(INVALID);
      expect(verifyOtp).not.toHaveBeenCalled();
    },
  );

  it("ignores an external destination", async () => {
    verifyOtp.mockResolvedValue({ error: null });

    await expect(open("?token_hash=abc&type=invite&next=https://evil.example")).rejects.toThrow(
      /^redirect:\/auth\/set-password$/,
    );
  });
});
