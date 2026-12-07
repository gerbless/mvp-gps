import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EXCEPTION_RULES,
  INCIDENT_TYPES,
  RECORD_LIMIT,
  buildTimeline,
  isTripOpen,
  listTripExceptions,
  listTripIncidents,
  ruleLabel,
} from "./records";
import type { TripEvent } from "./detail";

const logAuthFailure = vi.hoisted(() => vi.fn());
vi.mock("../auth/errors", () => ({ logAuthFailure }));

const ID = "11111111-1111-4111-8111-111111111111";

// A query builder that records each call and answers with the given result.
function supabase(result: unknown) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve(result);
  const tables: string[] = [];
  return {
    calls,
    tables,
    client: {
      from: (table: string) => {
        tables.push(table);
        return builder;
      },
    } as never,
  };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe("listTripIncidents", () => {
  const ROWS = [
    {
      id: "i1",
      type: "Retraso",
      description: "Taco en la ruta",
      created_at: "2026-12-07T12:00:00+00:00",
      author: { full_name: "Ana Pérez" },
    },
  ];

  it("reads the incidents of the trip from the oldest, with their author", async () => {
    const { calls, tables, client } = supabase({ data: ROWS, error: null, status: 200 });

    expect(await listTripIncidents(client, ID)).toEqual(ROWS);

    expect(tables).toEqual(["incidents"]);
    expect(calls).toContainEqual(["eq", "trip_id", ID]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: true }]);
    expect(calls).toContainEqual(["order", "id", { ascending: true }]);
    expect(calls).toContainEqual(["limit", RECORD_LIMIT]);
    const columns = calls.find((call) => call[0] === "select")?.[1] as string;
    expect(columns).toContain("author:profiles!created_by(full_name)");
    expect(columns).not.toContain("client_key");
  });

  it("answers an empty list when there are none and null when the read failed", async () => {
    expect(
      await listTripIncidents(supabase({ data: [], error: null, status: 200 }).client, ID),
    ).toEqual([]);

    const failed = supabase({ data: null, error: { code: "57014" }, status: 500 });
    expect(await listTripIncidents(failed.client, ID)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("list-trip-incidents", {
      name: "57014",
      status: 500,
    });
  });
});

describe("listTripExceptions", () => {
  const ROWS = [
    {
      id: "x1",
      rule: "entrega",
      reason: "Sin firma",
      created_at: "2026-12-07T13:00:00+00:00",
      author: { full_name: "Luis Soto" },
    },
  ];

  it("reads the exceptions of the trip from the oldest, with who authorized them", async () => {
    const { calls, tables, client } = supabase({ data: ROWS, error: null, status: 200 });

    expect(await listTripExceptions(client, ID)).toEqual(ROWS);

    expect(tables).toEqual(["trip_exceptions"]);
    expect(calls).toContainEqual(["eq", "trip_id", ID]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: true }]);
    expect(calls).toContainEqual(["limit", RECORD_LIMIT]);
    const columns = calls.find((call) => call[0] === "select")?.[1] as string;
    expect(columns).toContain("author:profiles!authorized_by(full_name)");
  });

  it("answers null when the read failed", async () => {
    const failed = supabase({ data: null, error: { code: "57014" }, status: 500 });

    expect(await listTripExceptions(failed.client, ID)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("list-trip-exceptions", {
      name: "57014",
      status: 500,
    });
  });
});

describe("buildTimeline", () => {
  const event = (id: string, at: string, to = "asignado"): TripEvent => ({
    id,
    from_status: "pendiente",
    to_status: to,
    source: "web",
    reason: null,
    created_at: at,
    actor: { full_name: "Luis Soto" },
  });
  const incident = (id: string, at: string) => ({
    id,
    type: "Retraso",
    description: "Taco",
    created_at: at,
    author: { full_name: "Ana Pérez" },
  });
  const exception = (id: string, at: string) => ({
    id,
    rule: "entrega",
    reason: "Sin firma",
    created_at: at,
    author: { full_name: "Luis Soto" },
  });

  it("mixes the three sources by hour, the oldest first", () => {
    const timeline = buildTimeline(
      [event("e1", "2026-12-07T10:00:00+00:00"), event("e2", "2026-12-07T14:00:00+00:00")],
      [incident("i1", "2026-12-07T12:00:00+00:00")],
      [exception("x1", "2026-12-07T13:00:00+00:00")],
    );

    expect(timeline.map((entry) => `${entry.kind}:${entry.id}`)).toEqual([
      "event:e1",
      "incident:i1",
      "exception:x1",
      "event:e2",
    ]);
  });

  it("keeps the order of the source when two entries share the hour", () => {
    const at = "2026-12-07T10:00:00+00:00";

    const timeline = buildTimeline([event("e1", at)], [incident("i1", at)], [exception("x1", at)]);

    expect(timeline.map((entry) => entry.id)).toEqual(["e1", "i1", "x1"]);
  });

  it("uses what could be read when a source failed", () => {
    const timeline = buildTimeline([event("e1", "2026-12-07T10:00:00+00:00")], null, [
      exception("x1", "2026-12-07T13:00:00+00:00"),
    ]);

    expect(timeline.map((entry) => entry.id)).toEqual(["e1", "x1"]);
    expect(buildTimeline(null, null, null)).toEqual([]);
  });

  it("carries the data of each entry untouched", () => {
    const [first, second, third] = buildTimeline(
      [event("e1", "2026-12-07T10:00:00+00:00")],
      [incident("i1", "2026-12-07T11:00:00+00:00")],
      [exception("x1", "2026-12-07T12:00:00+00:00")],
    );

    expect(first).toMatchObject({ kind: "event", item: { to_status: "asignado" } });
    expect(second).toMatchObject({ kind: "incident", item: { type: "Retraso" } });
    expect(third).toMatchObject({ kind: "exception", item: { rule: "entrega" } });
  });
});

describe("what the screen offers", () => {
  it("names the rules of an exception and the types of an incident", () => {
    expect(EXCEPTION_RULES).toEqual(["salida", "entrega"]);
    expect(ruleLabel("salida")).toBe("Salida");
    expect(ruleLabel("entrega")).toBe("Entrega");
    expect(ruleLabel("otra")).toBe("otra");
    expect(INCIDENT_TYPES).toEqual([
      "Daño en la carga",
      "Responsable ausente",
      "Documento faltante",
      "Retraso",
      "Otro",
    ]);
  });

  it.each([
    ["pendiente", true],
    ["en_transito", true],
    ["no_entregado", true],
    ["cerrado", false],
    ["cancelado", false],
    ["rechazado", false],
  ])("a %s trip is open for records: %s", (status, open) => {
    expect(isTripOpen(status)).toBe(open);
  });
});
