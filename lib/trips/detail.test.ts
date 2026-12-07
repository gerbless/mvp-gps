import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EVENT_LIMIT,
  EVIDENCE_LIMIT,
  SIGNED_URL_SECONDS,
  findTrip,
  listTripEvents,
  listTripEvidence,
} from "./detail";

const logAuthFailure = vi.hoisted(() => vi.fn());
vi.mock("../auth/errors", () => ({ logAuthFailure }));

const ID = "11111111-1111-4111-8111-111111111111";

const TRIP = {
  id: ID,
  code: "V-0001",
  status: "aceptado",
  created_at: "2026-12-07T10:00:00+00:00",
  driver: { profile: { full_name: "Ana Pérez" } },
  vehicle: { plate: "ABCD12" },
  request: null,
};

// A query builder that records each call and answers with the given result; `storage` answers the
// signing of the paths it is given.
function supabase(result: unknown, signed?: unknown) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit", "maybeSingle"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return method === "maybeSingle" ? Promise.resolve(result) : builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve(result);
  return {
    calls,
    client: {
      from: (table: string) => (calls.push(["from", table]), builder),
      storage: {
        from: (bucket: string) => ({
          createSignedUrls: async (paths: string[], seconds: number) => {
            calls.push(["sign", bucket, paths, seconds]);
            return signed;
          },
        }),
      },
    } as never,
  };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe("findTrip", () => {
  it("reads the trip with its driver, vehicle and request", async () => {
    const { calls, client } = supabase({ data: TRIP, error: null, status: 200 });

    expect(await findTrip(client, ID)).toEqual(TRIP);
    expect(calls).toEqual([
      ["from", "trips"],
      [
        "select",
        "id, code, status, created_at, driver:drivers(profile:profiles(full_name)), " +
          "vehicle:vehicles(plate), " +
          "request:transport_requests(id, pickup_at, origin_address, destination_address, " +
          "client:clients(name), origin:sites!origin_site_id(name, address), " +
          "destination:sites!destination_site_id(name, address))",
      ],
      ["eq", "id", ID],
      ["maybeSingle"],
    ]);
  });

  it("is undefined for a trip that does not exist and does not ask for an id that is not one", async () => {
    const missing = supabase({ data: null, error: null, status: 200 });
    const malformed = supabase({ data: null, error: null, status: 200 });

    expect(await findTrip(missing.client, ID)).toBeUndefined();
    expect(await findTrip(malformed.client, "not-an-id")).toBeUndefined();
    expect(malformed.calls).toEqual([]);
  });

  it("is null, and logs it, when the read fails", async () => {
    const { client } = supabase({ data: null, error: { code: "XX000" }, status: 500 });

    expect(await findTrip(client, ID)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("find-trip", { name: "XX000", status: 500 });
  });
});

describe("listTripEvents", () => {
  const EVENTS = [
    {
      id: "e1",
      from_status: null,
      to_status: "pendiente",
      source: "system",
      reason: null,
      created_at: "2026-12-07T10:00:00+00:00",
      actor: null,
    },
    {
      id: "e2",
      from_status: "pendiente",
      to_status: "asignado",
      source: "web",
      reason: "Cliente prioritario",
      created_at: "2026-12-07T11:00:00+00:00",
      actor: { full_name: "Ops Person" },
    },
  ];

  it("reads the events of the trip from the oldest, with a stable tie break and a limit", async () => {
    const { calls, client } = supabase({ data: EVENTS, error: null, status: 200 });

    expect(await listTripEvents(client, ID)).toEqual(EVENTS);
    expect(EVENT_LIMIT).toBe(200);
    expect(calls).toEqual([
      ["from", "trip_events"],
      [
        "select",
        "id, from_status, to_status, source, reason, created_at, actor:profiles!actor_id(full_name)",
      ],
      ["eq", "trip_id", ID],
      ["order", "created_at", { ascending: true }],
      ["order", "id", { ascending: true }],
      ["limit", 200],
    ]);
  });

  it("is an empty list for a trip without events, which is not a failed read", async () => {
    const { client } = supabase({ data: [], error: null, status: 200 });

    expect(await listTripEvents(client, ID)).toEqual([]);
  });

  it("is null, and logs it, when the read fails", async () => {
    const { client } = supabase({ data: null, error: { code: "42501" }, status: 403 });

    expect(await listTripEvents(client, ID)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("list-trip-events", { name: "42501", status: 403 });
  });
});

describe("listTripEvidence", () => {
  const ROWS = [
    {
      id: "v1",
      stage: "salida",
      kind: "foto",
      storage_path: `${ID}/salida/a.jpg`,
      signer_name: null,
      created_at: "2026-12-07T12:00:00+00:00",
    },
    {
      id: "v2",
      stage: "entrega",
      kind: "documento",
      storage_path: `${ID}/entrega/b.pdf`,
      signer_name: "Luis Soto",
      created_at: "2026-12-07T15:00:00+00:00",
    },
  ];

  it("reads the rows of the trip and signs their files for a short time, in the server", async () => {
    const { calls, client } = supabase(
      { data: ROWS, error: null, status: 200 },
      {
        data: [
          { path: `${ID}/entrega/b.pdf`, signedUrl: "https://files/b", error: null },
          { path: `${ID}/salida/a.jpg`, signedUrl: "https://files/a", error: null },
        ],
        error: null,
      },
    );

    expect(await listTripEvidence(client, ID)).toEqual([
      {
        id: "v1",
        stage: "salida",
        kind: "foto",
        signer_name: null,
        created_at: "2026-12-07T12:00:00+00:00",
        url: "https://files/a",
      },
      {
        id: "v2",
        stage: "entrega",
        kind: "documento",
        signer_name: "Luis Soto",
        created_at: "2026-12-07T15:00:00+00:00",
        url: "https://files/b",
      },
    ]);
    expect(SIGNED_URL_SECONDS).toBe(600);
    expect(EVIDENCE_LIMIT).toBe(200);
    expect(calls).toEqual([
      ["from", "evidence"],
      ["select", "id, stage, kind, storage_path, signer_name, created_at"],
      ["eq", "trip_id", ID],
      ["order", "created_at", { ascending: true }],
      ["order", "id", { ascending: true }],
      ["limit", 200],
      ["sign", "evidence", [`${ID}/salida/a.jpg`, `${ID}/entrega/b.pdf`], 600],
    ]);
  });

  it("does not sign anything for a trip without evidence", async () => {
    const { calls, client } = supabase({ data: [], error: null, status: 200 });

    expect(await listTripEvidence(client, ID)).toEqual([]);
    expect(calls.some(([name]) => name === "sign")).toBe(false);
  });

  it("leaves without a link only the file that could not be signed", async () => {
    const { client } = supabase(
      { data: ROWS, error: null, status: 200 },
      {
        data: [
          { path: `${ID}/salida/a.jpg`, signedUrl: "", error: "Object not found" },
          { path: `${ID}/entrega/b.pdf`, signedUrl: "https://files/b", error: null },
        ],
        error: null,
      },
    );

    const items = await listTripEvidence(client, ID);

    expect(items?.map((item) => item.url)).toEqual([null, "https://files/b"]);
  });

  it("leaves every file without a link, and logs it, when the signing fails altogether", async () => {
    const { client } = supabase(
      { data: ROWS, error: null, status: 200 },
      { data: null, error: { name: "StorageApiError", status: 500 } },
    );

    const items = await listTripEvidence(client, ID);

    expect(items?.map((item) => item.url)).toEqual([null, null]);
    expect(logAuthFailure).toHaveBeenCalledWith("sign-trip-evidence", {
      name: "StorageApiError",
      status: 500,
    });
  });

  it("never exposes the path of a file, only its link", async () => {
    const { client } = supabase(
      { data: ROWS, error: null, status: 200 },
      { data: [], error: null },
    );

    const items = await listTripEvidence(client, ID);

    expect(JSON.stringify(items)).not.toContain("storage_path");
    expect(JSON.stringify(items)).not.toContain("salida/a.jpg");
  });

  it("is null, and logs it, when the read of the rows fails", async () => {
    const { client } = supabase({ data: null, error: { code: "42501" }, status: 403 });

    expect(await listTripEvidence(client, ID)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("list-trip-evidence", {
      name: "42501",
      status: 403,
    });
  });
});
