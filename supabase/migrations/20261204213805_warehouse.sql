-- 20261204213805_warehouse.sql
-- Módulo de bodega: ingresos, eventos y despachos.

create type warehouse_source as enum ('viaje', 'tercero');
create type warehouse_status as enum ('en_stock', 'despachado', 'resuelto');

-- Ingresos a bodega
create table warehouse_entries (
  id              uuid primary key default gen_random_uuid(),
  source          warehouse_source not null,
  trip_id         uuid references trips (id),           -- si source = 'viaje'
  owner_name      text not null,                         -- dueño de la carga
  owner_rut       text,
  owner_client_id uuid references clients (id),          -- si aplica
  description     text,
  entered_at      timestamptz not null default now(),
  threshold_days  int not null default 7,                -- umbral de permanencia
  status          warehouse_status not null default 'en_stock',
  created_at      timestamptz not null default now()
);

create index warehouse_entries_status_idx on warehouse_entries (status);
create index warehouse_entries_owner_client_id_idx on warehouse_entries (owner_client_id);
create index warehouse_entries_trip_id_idx on warehouse_entries (trip_id);

-- Eventos de un ingreso (append-only)
create table warehouse_entry_events (
  id         uuid primary key default gen_random_uuid(),
  entry_id   uuid not null references warehouse_entries (id),
  type       text not null,
  created_at timestamptz not null default now()
);

create index warehouse_entry_events_entry_id_idx on warehouse_entry_events (entry_id);

-- Despachos (ligan una carga a su viaje de salida)
create table warehouse_dispatches (
  id               uuid primary key default gen_random_uuid(),
  entry_id         uuid not null references warehouse_entries (id),
  dispatch_trip_id uuid not null references trips (id),
  created_at       timestamptz not null default now()
);

create index warehouse_dispatches_entry_id_idx on warehouse_dispatches (entry_id);
create index warehouse_dispatches_trip_id_idx on warehouse_dispatches (dispatch_trip_id);
