-- 20261204213806_trip_positions.sql
-- Posiciones del viaje para el mapa. En el MVP la fuente es 'manual'/'seed';
-- la capa queda desacoplada para reemplazarla por GPS real en el producto completo.

create table trip_positions (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references trips (id),
  lat         double precision not null,
  lng         double precision not null,
  recorded_at timestamptz not null default now(),
  source      text not null default 'manual'   -- 'manual' | 'seed' | (futuro) 'gps'
);

create index trip_positions_trip_id_idx on trip_positions (trip_id);
create index trip_positions_trip_recorded_idx on trip_positions (trip_id, recorded_at desc);
