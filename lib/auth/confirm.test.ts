import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmAccessLink } from "./confirm";

const verifyOtp = vi.hoisted(() => vi.fn());
const signOut = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const createClient = vi.hoisted(() => vi.fn());

vi.mock("../supabase/server", () => ({
  createClient: async (options: unknown) => {
    createClient(options);
    return { auth: { verifyOtp, signOut }, rpc };
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const open = (query: string) =>
  confirmAccessLink(new Request(`http://127.0.0.1:3000/auth/confirm${query}`));

const INVALID = "redirect:/login?error=invite";
const UNAVAILABLE = "redirect:/login?error=unavailable";

afterEach(() => vi.resetAllMocks());

describe("confirmAccessLink", () => {
  it("logs a thrown failure without its message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    verifyOtp.mockRejectedValue(new TypeError("ana@example.com"));

    await expect(open("?token_hash=abc&type=invite")).rejects.toThrow(UNAVAILABLE);
    expect(log.mock.calls).toEqual([
      ["Auth service failure", { operation: "confirm-link", name: "TypeError" }],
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

  it.each(["", "?type=invite", "?token_hash=abc", "?token_hash=abc&type=magiclink"])(
    "rejects %j without calling Supabase",
    async (query) => {
      await expect(open(query)).rejects.toThrow(INVALID);
      expect(verifyOtp).not.toHaveBeenCalled();
    },
  );

  it("verifies a link to create the password of an already opened invitation", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    rpc.mockResolvedValue({ data: true, error: null });

    await expect(open("?token_hash=abc&type=recovery")).rejects.toThrow(
      "redirect:/auth/set-password",
    );
    expect(verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "abc" });
    expect(rpc).toHaveBeenCalledWith("own_password_pending");
    expect(signOut).not.toHaveBeenCalled();
  });

  it("does not recover the password of an account that already chose one", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    rpc.mockResolvedValue({ data: false, error: null });
    signOut.mockResolvedValue({ error: null });

    await expect(open("?token_hash=abc&type=recovery")).rejects.toThrow(INVALID);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("leaves no session when the account cannot be checked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    verifyOtp.mockResolvedValue({ error: null });
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST000" } });
    signOut.mockResolvedValue({ error: { status: 503 } });

    await expect(open("?token_hash=abc&type=recovery")).rejects.toThrow(UNAVAILABLE);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("leaves no session when the account check throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    verifyOtp.mockResolvedValue({ error: null });
    rpc.mockRejectedValue(new TypeError("fetch failed"));
    signOut.mockResolvedValue({ error: null });

    await expect(open("?token_hash=abc&type=recovery")).rejects.toThrow(UNAVAILABLE);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("can always remove the session a password link opens", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    rpc.mockResolvedValue({ data: false, error: null });
    signOut.mockResolvedValue({ error: null });

    await expect(open("?token_hash=abc&type=recovery")).rejects.toThrow(INVALID);
    expect(createClient).toHaveBeenCalledWith({ endingSession: true });
  });

  it("asks nothing else for an invitation", async () => {
    verifyOtp.mockResolvedValue({ error: null });

    await expect(open("?token_hash=abc&type=invite")).rejects.toThrow(
      "redirect:/auth/set-password",
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ignores an external destination", async () => {
    verifyOtp.mockResolvedValue({ error: null });

    await expect(open("?token_hash=abc&type=invite&next=https://evil.example")).rejects.toThrow(
      /^redirect:\/auth\/set-password$/,
    );
  });
});
