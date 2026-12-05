-- 20261204213803_requests_and_trips.sql
-- Solicitudes de transporte, viajes, eventos, incidencias y excepciones.

create type request_status as enum
  ('enviada', 'aprobada', 'rechazada', 'en_ejecucion', 'completada', 'cancelada');

create type contact_role as enum
  ('responsable_origen', 'responsable_destino', 'aviso');

create type trip_status as enum
  ('pendiente', 'asignado', 'aceptado', 'en_origen', 'en_transito',
   'en_destino', 'entregado', 'cerrado', 'rechazado', 'cancelado', 'no_entregado');

-- Solicitudes de transporte
create table transport_requests (
  id                   uuid primary key default gen_random_uuid(),
  client_id            uuid not null references clients (id),
  created_by           uuid not null references profiles (id),
  origin_site_id       uuid references sites (id),
  origin_address       text,
  destination_site_id  uuid references sites (id),
  destination_address  text,
  pickup_at            timestamptz not null,
  cargo_description    text not null,
  status               request_status not null default 'enviada',
  reject_reason        text,
  created_at           timestamptz not null default now()
);

create index transport_requests_client_id_idx on transport_requests (client_id);
create index transport_requests_status_idx on transport_requests (status);

-- Contactos de una solicitud (responsables y contactos de aviso)
create table request_contacts (
  id         uuid primary key default gen_random_uuid(),
  request_id uuid not null references transport_requests (id) on delete cascade,
  role       contact_role not null,
  name       text not null,
  phone      text not null
);

create index request_contacts_request_id_idx on request_contacts (request_id);

-- Viajes (unidad de ejecución)
create table trips (
  id         uuid primary key default gen_random_uuid(),
  request_id uuid not null references transport_requests (id),
  client_id  uuid not null references clients (id),  -- denormalizado para RLS
  code       text not null unique,                    -- p. ej. V-0231 (autogenerado)
  status     trip_status not null default 'pendiente',
  driver_id  uuid references drivers (id),
  vehicle_id uuid references vehicles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trips_request_id_idx on trips (request_id);
create index trips_client_id_idx on trips (client_id);
create index trips_driver_id_idx on trips (driver_id);
create index trips_status_idx on trips (status);

-- Historial de transiciones (append-only)
create table trip_events (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references trips (id),
  from_status trip_status,
  to_status   trip_status not null,
  actor_id    uuid references profiles (id),
  source      text,                                  -- 'web' | 'app' | 'system'
  created_at  timestamptz not null default now()
);

create index trip_events_trip_id_idx on trip_events (trip_id);

-- Incidencias del viaje
create table incidents (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references trips (id),
  type        text not null,
  description text,
  created_by  uuid references profiles (id),
  created_at  timestamptz not null default now()
);

create index incidents_trip_id_idx on incidents (trip_id);

-- Excepciones autorizadas por Operaciones
create table trip_exceptions (
  id            uuid primary key default gen_random_uuid(),
  trip_id       uuid not null references trips (id),
  reason        text not null,
  authorized_by uuid not null references profiles (id),
  created_at    timestamptz not null default now()
);

create index trip_exceptions_trip_id_idx on trip_exceptions (trip_id);
