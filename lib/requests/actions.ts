"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { isInternationalPhone, normalizePhone } from "../phone";
import { createClient } from "../supabase/server";
import { MAX_NOTICES } from "./fields";
import { santiagoToUtc } from "../time/santiago";

// `attempt` changes on every answer so the form can be rebuilt with the values to show. `key` is
// the creation key for the next request, once this one was filed.
export type RequestState = {
  attempt: number;
  error?: string;
  done?: string;
  key?: string;
  values?: Record<string, string>;
};

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const ORIGIN =
  "Elige el origen: un sitio guardado o escribe una dirección (máximo 200 caracteres).";
const DESTINATION =
  "Elige el destino: un sitio guardado o escribe una dirección (máximo 200 caracteres).";
const PICKUP = "Ingresa la fecha y hora de retiro, en el futuro.";
const CARGO = "Describe la carga (máximo 1000 caracteres).";
const ORIGIN_CONTACT = "Ingresa el nombre y el teléfono del responsable en origen.";
const DESTINATION_CONTACT = "Ingresa el nombre y el teléfono del responsable en destino.";
const NO_NOTICE = "Agrega al menos un contacto de aviso.";
const PARTIAL_NOTICE = "Cada contacto de aviso necesita nombre y teléfono.";
const PHONE = "Ingresa los teléfonos en formato internacional, por ejemplo +56912345678.";
const NAME = "Los nombres tienen hasta 120 caracteres.";
// Codes raised by create_transport_request, which is the one that validates.
const REFUSALS = new Map([
  ["LT401", "Elige un cliente existente."],
  ["LT402", CARGO],
  ["LT403", PICKUP],
  [
    "LT404",
    "Revisa el origen y el destino: un sitio guardado o una dirección de hasta 200 caracteres.",
  ],
  ["LT405", "El sitio elegido no pertenece al cliente."],
  [
    "LT406",
    "Revisa los contactos: un responsable en origen, uno en destino y de 1 a 5 avisos, con teléfono en formato internacional.",
  ],
  ["42501", "No tienes permiso para crear solicitudes."],
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BLANK_EDGES = /^\s+|\s+$/g;

const NOTICE_ROWS = Array.from({ length: MAX_NOTICES }, (_, index) => index + 1);
const FIELDS = [
  "creationKey",
  "clientId",
  "originSite",
  "originAddress",
  "destinationSite",
  "destinationAddress",
  "pickupAt",
  "cargo",
  "originName",
  "originPhone",
  "destinationName",
  "destinationPhone",
  ...NOTICE_ROWS.flatMap((row) => [`avisoName${row}`, `avisoPhone${row}`]),
];

type Contact = { role: string; name: string; phone: string };

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

const trimmed = (text: string) => text.replace(BLANK_EDGES, "");
const idOrNull = (text: string) => (UUID.test(text) ? text : null);

// A site wins over an address; with neither the end is not chosen. An address of more than 200
// characters is refused here and again by the database.
function end(site: string, address: string) {
  const siteId = idOrNull(site);
  if (siteId) {
    return { site: siteId, address: null };
  }
  const text = trimmed(address);
  return text !== "" && text.length <= 200 ? { site: null, address: text } : undefined;
}

// A contact with both fields, nothing when both are empty, or null when only one is filled.
function person(role: string, name: string, phone: string): Contact | undefined | null {
  const cleaned = trimmed(name);
  const typedPhone = trimmed(phone);
  if (cleaned === "" && typedPhone === "") {
    return undefined;
  }
  return cleaned === "" || typedPhone === "" ? null : { role, name: cleaned, phone: typedPhone };
}

// The contacts to send, or what to tell the person.
function contacts(data: FormData): { list: Contact[] } | { error: string } {
  const responsible = [
    ["responsable_origen", "originName", "originPhone", ORIGIN_CONTACT],
    ["responsable_destino", "destinationName", "destinationPhone", DESTINATION_CONTACT],
  ] as const;
  const list: Contact[] = [];
  for (const [role, name, phone, message] of responsible) {
    const contact = person(role, field(data, name), field(data, phone));
    if (!contact) {
      return { error: message };
    }
    list.push(contact);
  }
  const notices = NOTICE_ROWS.map((row) =>
    person("aviso", field(data, `avisoName${row}`), field(data, `avisoPhone${row}`)),
  );
  if (notices.includes(null)) {
    return { error: PARTIAL_NOTICE };
  }
  const given = notices.filter((notice): notice is Contact => !!notice);
  if (given.length === 0) {
    return { error: NO_NOTICE };
  }
  const all = [...list, ...given].map((contact) => ({
    ...contact,
    phone: normalizePhone(contact.phone),
  }));
  if (all.some((contact) => contact.name.length > 120)) {
    return { error: NAME };
  }
  if (!all.every((contact) => isInternationalPhone(contact.phone))) {
    return { error: PHONE };
  }
  return { list: all };
}

export async function createRequest(state: RequestState, data: FormData): Promise<RequestState> {
  const values = Object.fromEntries(FIELDS.map((name) => [name, field(data, name)]));
  const attempt = state.attempt + 1;
  const refuse = (error: string) => ({ attempt, error, values });

  const origin = end(values.originSite, values.originAddress);
  if (!origin) {
    return refuse(ORIGIN);
  }
  const destination = end(values.destinationSite, values.destinationAddress);
  if (!destination) {
    return refuse(DESTINATION);
  }
  const pickup = santiagoToUtc(values.pickupAt);
  if (!pickup || pickup.getTime() <= Date.now()) {
    return refuse(PICKUP);
  }
  const cargo = trimmed(values.cargo);
  if (cargo === "" || cargo.length > 1000) {
    return refuse(CARGO);
  }
  const people = contacts(data);
  if ("error" in people) {
    return refuse(people.error);
  }

  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return refuse(SERVICE_FAILURE);
  }
  if (!user) {
    redirect("/login");
  }

  const { error, status } = await supabase.rpc("create_transport_request", {
    p_creation_key: idOrNull(values.creationKey),
    p_client_id: idOrNull(values.clientId),
    p_origin_site_id: origin.site,
    p_origin_address: origin.address,
    p_destination_site_id: destination.site,
    p_destination_address: destination.address,
    p_pickup_at: pickup.toISOString(),
    p_cargo: cargo,
    p_contacts: people.list,
  });
  if (error) {
    const refusal = REFUSALS.get(error.code) ?? (status === 401 ? SESSION_REFUSED : undefined);
    if (!refusal) {
      logAuthFailure("create-request", { name: error.code, status });
    }
    return refuse(refusal ?? SERVICE_FAILURE);
  }
  return { attempt, done: "Solicitud enviada.", key: randomUUID() };
}
