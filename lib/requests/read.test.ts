import { afterEach, describe, expect, it, vi } from "vitest";
import { REQUEST_LIMIT, findRequest, listRequestSites, listRequests } from "./read";

const logAuthFailure = vi.hoisted(() => vi.fn());
vi.mock("../auth/errors", () => ({ logAuthFailure }));

const SITE = { id: "site-1", client_id: "client-1", name: "Bodega", address: "Calle 1" };

// A query builder that records each call and answers with the given result.
function supabase(result: unknown) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "order", "eq", "limit", "maybeSingle"]) {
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

const ID = "0b9b1a0e-6f2d-4d57-9a53-0c6f2f3a8d11";
const ROW = {
  id: ID,
  status: "enviada",
  pickup_at: "2026-12-10T12:30:00+00:00",
  cargo_description: "Cemento",
  origin_address: null,
  destination_address: "Ruta 5 km 20",
  created_at: "2026-12-07T10:00:00+00:00",
  client: { name: "Besalco" },
  origin: { name: "Bodega", address: "Calle 1" },
  destination: null,
};
const LIST_COLUMNS =
  "id, status, pickup_at, cargo_description, origin_address, destination_address, created_at, " +
  "client:clients(name), origin:sites!origin_site_id(name, address), " +
  "destination:sites!destination_site_id(name, address)";
const DETAIL_COLUMNS =
  "id, status, pickup_at, cargo_description, origin_address, destination_address, created_at, " +
  "reject_reason, decided_at, decider:profiles!decided_by(full_name), client:clients(name), origin:sites!origin_site_id(name, address), " +
  "destination:sites!destination_site_id(name, address), request_contacts(role, name, phone), trips(id, code, status)";

describe("listRequests", () => {
  it("lists the newest requests first, up to the limit", async () => {
    const { calls, client } = supabase({ data: [ROW], error: null, status: 200 });

    expect(await listRequests(client)).toEqual([ROW]);
    expect(REQUEST_LIMIT).toBe(100);
    expect(calls).toEqual([
      ["from", "transport_requests"],
      ["select", LIST_COLUMNS],
      ["order", "created_at", { ascending: false }],
      ["limit", 100],
    ]);
  });

  it("asks the database for one state when filtered", async () => {
    const { calls, client } = supabase({ data: [], error: null, status: 200 });

    expect(await listRequests(client, "aprobada")).toEqual([]);
    expect(calls).toEqual([
      ["from", "transport_requests"],
      ["select", LIST_COLUMNS],
      ["eq", "status", "aprobada"],
      ["order", "created_at", { ascending: false }],
      ["limit", 100],
    ]);
  });

  it("is null, not empty, when the read fails, and logs only the code", async () => {
    const { client } = supabase({
      data: null,
      error: { code: "XX000", message: "secret" },
      status: 500,
    });

    expect(await listRequests(client)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("list-requests", { name: "XX000", status: 500 });
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
  });
});

describe("findRequest", () => {
  const DETAIL = {
    ...ROW,
    reject_reason: null,
    request_contacts: [{ role: "aviso", name: "Ana", phone: "+56911111111" }],
  };

  it("reads one request with its contacts", async () => {
    const { calls, client } = supabase({ data: DETAIL, error: null, status: 200 });

    expect(await findRequest(client, ID)).toEqual(DETAIL);
    expect(calls).toEqual([
      ["from", "transport_requests"],
      ["select", DETAIL_COLUMNS],
      ["eq", "id", ID],
      ["maybeSingle"],
    ]);
  });

  it("is undefined when there is no such request or it is not visible", async () => {
    const { client } = supabase({ data: null, error: null, status: 200 });

    expect(await findRequest(client, ID)).toBeUndefined();
  });

  it.each(["", "abc", "1", `${ID}x`, `x${ID}`, "' or 1=1 --"])(
    "is undefined without asking the database for the id %j",
    async (id) => {
      const { calls, client } = supabase({ data: DETAIL, error: null, status: 200 });

      expect(await findRequest(client, id)).toBeUndefined();
      expect(calls).toEqual([]);
    },
  );

  it("is null, not missing, when the read fails, and logs only the code", async () => {
    const { client } = supabase({
      data: null,
      error: { code: "XX000", message: "secret" },
      status: 500,
    });

    expect(await findRequest(client, ID)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("find-request", { name: "XX000", status: 500 });
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
  });
});
