import { afterEach, describe, expect, it, vi } from "vitest";
import { TRIP_LIMIT, listTrips } from "./read";

const logAuthFailure = vi.hoisted(() => vi.fn());
vi.mock("../auth/errors", () => ({ logAuthFailure }));

const TRIP = {
  id: "trip-1",
  code: "V-0001",
  status: "pendiente",
  created_at: "2026-12-07T10:00:00+00:00",
  driver_id: null,
  vehicle: null,
  request: {
    id: "request-1",
    pickup_at: "2026-12-10T12:30:00+00:00",
    origin_address: "Calle 1",
    destination_address: "Calle 2",
    client: { name: "Constructora Alfa" },
    origin: null,
    destination: null,
  },
};

// A query builder that records each call and answers with the given result.
function supabase(result: unknown) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "order", "limit"]) {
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

describe("listTrips", () => {
  it("reads the trips with their request, newest first and limited", async () => {
    const { calls, client } = supabase({ data: [TRIP], error: null, status: 200 });

    expect(await listTrips(client)).toEqual([TRIP]);
    expect(TRIP_LIMIT).toBe(100);
    expect(calls).toEqual([
      ["from", "trips"],
      [
        "select",
        "id, code, status, created_at, driver_id, vehicle:vehicles(plate), " +
          "request:transport_requests(id, pickup_at, origin_address, destination_address, " +
          "client:clients(name), origin:sites!origin_site_id(name, address), " +
          "destination:sites!destination_site_id(name, address))",
      ],
      ["order", "created_at", { ascending: false }],
      ["limit", 100],
    ]);
  });

  it("is an empty list when there are no trips", async () => {
    const { client } = supabase({ data: [], error: null, status: 200 });

    expect(await listTrips(client)).toEqual([]);
  });

  it("is null, not empty, when the read fails, and logs only the code", async () => {
    const { client } = supabase({
      data: null,
      error: { code: "XX000", message: "secret" },
      status: 500,
    });

    expect(await listTrips(client)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("list-trips", { name: "XX000", status: 500 });
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
  });
});
