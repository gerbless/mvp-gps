import { afterEach, describe, expect, it, vi } from "vitest";
import { listRequestSites } from "./read";

const logAuthFailure = vi.hoisted(() => vi.fn());
vi.mock("../auth/errors", () => ({ logAuthFailure }));

const SITE = { id: "site-1", client_id: "client-1", name: "Bodega", address: "Calle 1" };

// A query builder that records each call and answers with the given result.
function supabase(result: unknown) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "order"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve(result);
  return {
    calls,
    client: { from: (table: string) => (calls.push(["from", table]), builder) } as never,
  };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe("listRequestSites", () => {
  it("lists the sites the session can read, by name", async () => {
    const { calls, client } = supabase({ data: [SITE], error: null, status: 200 });

    expect(await listRequestSites(client)).toEqual([SITE]);
    expect(calls).toEqual([
      ["from", "sites"],
      ["select", "id, client_id, name, address"],
      ["order", "name"],
    ]);
  });

  it("is an empty list when there are no sites", async () => {
    const { client } = supabase({ data: [], error: null, status: 200 });

    expect(await listRequestSites(client)).toEqual([]);
  });

  it("is null, not empty, when the read fails, and logs only the code", async () => {
    const { client } = supabase({
      data: null,
      error: { code: "XX000", message: "secret" },
      status: 500,
    });

    expect(await listRequestSites(client)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("list-request-sites", {
      name: "XX000",
      status: 500,
    });
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
  });
});
