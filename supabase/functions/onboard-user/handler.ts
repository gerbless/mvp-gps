// User onboarding rules (MVP-20). No runtime imports, so Vitest can run it.
import { canonicalRut } from "../_shared/rut.ts";

export type UserRole = "operaciones" | "cliente" | "conductor";

export type OnboardInput = {
  email: string;
  fullName: string;
  role: UserRole;
  phone: string | null;
  clientId: string | null;
  clientName: string | null;
  clientRut: string | null;
};

export type OnboardDeps = {
  findCaller(token: string): Promise<"operations" | "forbidden" | "unauthenticated">;
  findAccount(email: string): Promise<string | null>;
  organizationExists(id: string): Promise<boolean>;
  organizationNameTaken(name: string): Promise<boolean>;
  // Removes the account only if it never got a profile nor was activated, is not banned and
  // is not recent, as one operation in the database.
  releaseAccount(
    userId: string,
  ): Promise<"released" | "in_use" | "recent" | "activated" | "blocked">;
  // Keeps a trace of a removal: the person's earlier link stops working.
  logRelease(userId: string, requestId: string): void;
  invite(
    email: string,
    requestId: string,
  ): Promise<
    { status: "invited"; userId: string } | { status: "exists" | "rate_limited" | "invalid_email" }
  >;
  saveRecords(
    userId: string,
    input: OnboardInput,
  ): Promise<"saved" | "has_profile" | "organization_exists" | "organization_missing">;
  // Removes the account only if it has no profile and this request created it,
  // as one operation in the database.
  discardAccount(userId: string, requestId: string): Promise<"discarded" | "in_use" | "not_owned">;
  log(operation: string, error: unknown): void;
};

type Field = "email" | "fullName" | "role" | "organization" | "clientRut" | "phone";

const ROLES: readonly string[] = ["operaciones", "cliente", "conductor"];
// Stricter than Auth, which answers some malformed addresses with a server error.
const EMAIL =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// E.164, the format WhatsApp needs.
const PHONE = /^\+[1-9]\d{7,14}$/;
const MAX_LENGTH = 120;

function reply(status: number, body: object) {
  return Response.json(body, { status });
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function parseInput(body: unknown): { input: OnboardInput } | { field: Field } {
  const data = (typeof body === "object" && body ? body : {}) as Record<string, unknown>;

  const email = text(data.email).toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) {
    return { field: "email" };
  }
  const fullName = text(data.fullName);
  if (!fullName || fullName.length > MAX_LENGTH) {
    return { field: "fullName" };
  }
  if (!ROLES.includes(text(data.role))) {
    return { field: "role" };
  }
  const role = text(data.role) as UserRole;
  const input: OnboardInput = {
    email,
    fullName,
    role,
    phone: null,
    clientId: null,
    clientName: null,
    clientRut: null,
  };

  if (role === "cliente") {
    const clientId = text(data.clientId);
    const clientName = text(data.clientName);
    const chosen = UUID.test(clientId) && !clientName;
    const created = !clientId && !!clientName && clientName.length <= MAX_LENGTH;
    if (!chosen && !created) {
      return { field: "organization" };
    }
    // A new organization is identified by a valid RUT, checked before anything is created.
    const clientRut = created ? canonicalRut(data.clientRut) : null;
    if (created && !clientRut) {
      return { field: "clientRut" };
    }
    input.clientId = chosen ? clientId.toLowerCase() : null;
    input.clientName = created ? clientName : null;
    input.clientRut = clientRut;
  }

  if (role === "conductor") {
    const phone = text(data.phone).replace(/\s/g, "");
    if (!PHONE.test(phone)) {
      return { field: "phone" };
    }
    input.phone = phone;
  }

  return { input };
}

async function checkOrganization(input: OnboardInput, deps: OnboardDeps) {
  if (input.clientId && !(await deps.organizationExists(input.clientId))) {
    return reply(422, { error: "organization_missing" });
  }
  // The database compares names, with the same rule as its unique index.
  if (input.clientName && (await deps.organizationNameTaken(input.clientName))) {
    return reply(409, { error: "organization_exists" });
  }
  return null;
}

// The account exists but its records do not: it is removed so no account stays without a profile.
async function saveOrUndo(
  userId: string,
  requestId: string,
  input: OnboardInput,
  deps: OnboardDeps,
) {
  let outcome: Awaited<ReturnType<OnboardDeps["saveRecords"]>> | "failed";
  try {
    outcome = await deps.saveRecords(userId, input);
  } catch (error) {
    deps.log("save-records", error);
    outcome = "failed";
  }

  if (outcome === "saved") {
    return reply(201, { ok: true });
  }
  // Someone else onboarded this account in the meantime: it is in use and stays.
  if (outcome === "has_profile") {
    return reply(409, { error: "account_exists" });
  }

  let discarded;
  try {
    discarded = await deps.discardAccount(userId, requestId);
  } catch (error) {
    deps.log("discard-account", error);
    return reply(500, { error: "incomplete" });
  }

  if (discarded === "in_use") {
    // Without an answer to the save, the profile found is the one it wrote.
    return outcome === "failed" ? reply(201, { ok: true }) : reply(409, { error: "account_exists" });
  }
  if (outcome === "organization_exists") {
    return reply(409, { error: outcome });
  }
  if (outcome === "organization_missing") {
    return reply(422, { error: outcome });
  }
  return reply(500, { error: "creation_failed" });
}

// The invitation got no clear answer: Auth may have created the account anyway.
async function undoInvitation(email: string, requestId: string, deps: OnboardDeps) {
  try {
    const userId = await deps.findAccount(email);
    if (!userId) {
      return reply(503, { error: "unavailable" });
    }
    const discarded = await deps.discardAccount(userId, requestId);
    if (discarded === "discarded") {
      return reply(500, { error: "creation_failed" });
    }
    // Another request created it and may still be saving its profile.
    return discarded === "in_use"
      ? reply(409, { error: "account_exists" })
      : reply(503, { error: "unavailable" });
  } catch (error) {
    deps.log("undo-invitation", error);
    return reply(500, { error: "incomplete" });
  }
}

export async function handleOnboard(request: Request, deps: OnboardDeps): Promise<Response> {
  if (request.method !== "POST") {
    return reply(405, { error: "method_not_allowed" });
  }
  const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) {
    return reply(401, { error: "unauthenticated" });
  }

  try {
    const caller = await deps.findCaller(token);
    if (caller !== "operations") {
      return reply(caller === "forbidden" ? 403 : 401, { error: caller });
    }

    const parsed = parseInput(await request.json().catch(() => null));
    if ("field" in parsed) {
      return reply(422, { error: "invalid", field: parsed.field });
    }
    const { input } = parsed;

    const rejected = await checkOrganization(input, deps);
    if (rejected) {
      return rejected;
    }
    // Tells this request's account apart from one another request is creating.
    const requestId = crypto.randomUUID();

    // Inviting a pending account would hand back that same account. One left without a
    // profile is removed first, so the new invitation carries the chosen role.
    const existing = await deps.findAccount(input.email);
    if (existing) {
      const state = await deps.releaseAccount(existing);
      if (state !== "released") {
        const kept = state === "activated" || state === "blocked";
        return reply(409, { error: kept ? "account_without_profile" : "account_exists" });
      }
      deps.logRelease(existing, requestId);
    }

    let invitation;
    try {
      invitation = await deps.invite(input.email, requestId);
    } catch (error) {
      deps.log("invite", error);
      return await undoInvitation(input.email, requestId, deps);
    }
    if (invitation.status === "exists") {
      return reply(409, { error: "account_exists" });
    }
    if (invitation.status === "rate_limited") {
      return reply(429, { error: "rate_limited" });
    }
    if (invitation.status !== "invited") {
      return reply(422, { error: "invalid", field: "email" });
    }
    return await saveOrUndo(invitation.userId, requestId, input, deps);
  } catch (error) {
    deps.log("onboard-user", error);
    return reply(503, { error: "unavailable" });
  }
}
