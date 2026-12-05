-- 20261204213802_identity_and_masters.sql
-- Identidad, acceso y datos maestros (clientes, sitios, conductores, vehículos).
-- Convención: tablas y columnas en minúsculas, snake_case.

-- Roles del sistema
create type user_role as enum ('operaciones', 'cliente', 'conductor');

-- Tipo de vehículo
create type vehicle_kind as enum ('camion', 'tracto', 'semirremolque');

-- Clientes (organizaciones que solicitan transporte)
create table clients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  rut        text,
  created_at timestamptz not null default now()
);

-- Perfiles, ligados 1:1 a auth.users
create table profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null,
  phone      text,
  role       user_role not null,
  client_id  uuid references clients (id),   -- solo para rol 'cliente'
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create index profiles_role_idx on profiles (role);
create index profiles_client_id_idx on profiles (client_id);

-- Sitios de un cliente (orígenes/destinos guardados)
create table sites (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references clients (id) on delete cascade,
  name       text not null,
  address    text,
  lat        double precision,
  lng        double precision,
  created_at timestamptz not null default now()
);

create index sites_client_id_idx on sites (client_id);

-- Vehículos
create table vehicles (
  id         uuid primary key default gen_random_uuid(),
  plate      text not null unique,
  kind       vehicle_kind not null default 'camion',
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Conductores: extensión del perfil con rol 'conductor'
create table drivers (
  id                  uuid primary key references profiles (id) on delete cascade,
  assigned_vehicle_id uuid references vehicles (id),
  created_at          timestamptz not null default now()
);

create index drivers_assigned_vehicle_id_idx on drivers (assigned_vehicle_id);
