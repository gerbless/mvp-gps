-- 20261204213804_evidence_links_notifications.sql
-- Evidencia, enlaces públicos de evidencia y notificaciones.

create type evidence_stage as enum ('salida', 'llegada', 'entrega', 'ruta');
create type evidence_kind  as enum ('foto', 'video', 'documento');

create type notify_channel as enum ('whatsapp', 'email');
create type notify_event   as enum ('salida', 'llegada', 'entrega', 'bodega_alerta');
create type notify_status   as enum ('pendiente', 'enviado', 'fallido');

-- Evidencia (append-only)
create table evidence (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references trips (id),
  stage        evidence_stage not null,
  kind         evidence_kind not null,
  storage_path text not null,
  signer_name  text,                       -- solo para documento de entrega
  file_hash    text,                       -- opcional, para integridad
  created_by   uuid references profiles (id),
  created_at   timestamptz not null default now()
);

create index evidence_trip_id_idx on evidence (trip_id);
create index evidence_trip_stage_idx on evidence (trip_id, stage);

-- Enlaces públicos de evidencia (se guarda el hash del token, no el token)
create table evidence_links (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references trips (id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index evidence_links_trip_id_idx on evidence_links (trip_id);

-- Accesos al enlace (append-only)
create table link_accesses (
  id          uuid primary key default gen_random_uuid(),
  link_id     uuid not null references evidence_links (id),
  accessed_at timestamptz not null default now()
);

create index link_accesses_link_id_idx on link_accesses (link_id);

-- Notificaciones (status mutable; dedupe_key da idempotencia)
create table notifications (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid references trips (id),
  channel    notify_channel not null,
  event      notify_event not null,
  recipient  text not null,
  status     notify_status not null default 'pendiente',
  dedupe_key text not null unique,
  created_at timestamptz not null default now()
);

create index notifications_trip_id_idx on notifications (trip_id);
create index notifications_status_idx on notifications (status);

-- Intentos de envío (append-only)
create table notification_attempts (
  id              uuid primary key default gen_random_uuid(),
  notification_id uuid not null references notifications (id),
  status          notify_status not null,
  error           text,
  attempted_at    timestamptz not null default now()
);

create index notification_attempts_notification_id_idx
  on notification_attempts (notification_id);
