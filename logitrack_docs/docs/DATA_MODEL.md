# Modelo de datos — LogiTrack MVP

Cubre la épica **E3 (Modelo de datos y RLS)** y es referencia para E4–E10.

Convenciones:
- Claves primarias `uuid` (`gen_random_uuid()`).
- Timestamps en **UTC** (`timestamptz`), columna `created_at` por defecto `now()`.
- Tablas de eventos **append-only** (sin update/delete por usuarios).
- `client_id` presente en toda tabla con datos de un cliente, para aislamiento por RLS.
- El SQL de abajo es **referencia**; la implementación real son migraciones en `supabase/migrations/`.

## Diagrama entidad-relación (resumen)

```mermaid
erDiagram
    clients ||--o{ sites : tiene
    clients ||--o{ profiles : "usuarios cliente"
    clients ||--o{ transport_requests : solicita
    transport_requests ||--o{ request_contacts : contactos
    transport_requests ||--o{ trips : genera
    profiles ||--o{ drivers : "es conductor"
    drivers ||--o{ driver_vehicle_assignments : "tiene o tuvo"
    vehicles ||--o{ driver_vehicle_assignments : "asignado en"
    trips ||--o| vehicle_usage : uso
    trips ||--o{ trip_events : historial
    trips ||--o{ trip_assignments : "asignado a"
    trips ||--o{ evidence : evidencia
    trips ||--o{ incidents : incidencias
    trips ||--o{ trip_exceptions : excepciones
    trips ||--o{ evidence_links : enlaces
    trips ||--o{ notifications : avisos
    trips ||--o{ trip_positions : posiciones
    warehouse_entries ||--o{ warehouse_entry_events : eventos
    warehouse_entries ||--o| warehouse_dispatches : despacho
```

## Tablas

### Identidad y acceso

```sql
-- Roles del sistema
create type user_role as enum ('operaciones', 'cliente', 'conductor');

create table clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  rut text not null,   -- RUT chileno en forma canónica `76000000-0` (MVP-30)
  created_at timestamptz not null default now()
);
-- El RUT es obligatorio y válido: cuerpo de 7 u 8 dígitos, guion y dígito verificador (módulo 11, 0-9 o K).
-- `canonical_rut` lo valida y lo deja canónico; la restricción `clients_rut_valid` y un trigger lo exigen.
-- La pantalla lo muestra como `76.000.000-0`. El RUT no es único todavía (MVP-33).
-- El nombre de la organización no se repite (MVP-20).
-- organization_key: minúsculas y espaciado normalizado
create unique index clients_name_unique on clients (organization_key(name));

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  phone text,
  phone_verified_at timestamptz,           -- solo el servidor; se borra al cambiar el teléfono
  role user_role not null,
  client_id uuid references clients(id),   -- obligatorio para 'cliente', nulo en los demás (check)
  active boolean not null default true,
  created_at timestamptz not null default now(),
  password_pending boolean not null default false  -- Auth puso una contraseña que la persona no eligió (MVP-70)
);

create table sites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),  -- un cliente con sitios no se borra
  name text not null,                              -- no puede quedar en blanco, igual que clients.name
  address text,
  lat double precision,                            -- lat y lng van juntas y dentro de rango, o no van
  lng double precision,
  created_at timestamptz not null default now()
);
```

### Flota

```sql
create type vehicle_kind as enum ('camion', 'tracto', 'semirremolque');

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  plate text not null unique,              -- única sin distinguir mayúsculas, espacios ni signos
  kind vehicle_kind not null default 'camion',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Solo un perfil con rol 'conductor' tiene ficha, y conserva ese rol mientras la tenga.
create table drivers (
  id uuid primary key references profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
```

### Asignación y uso de vehículos (MVP-24)

Un conductor puede tener varios vehículos y un vehículo puede estar asignado a varios conductores. Hay dos historiales: quién **tenía asignado** un vehículo y quién lo **usó** en un viaje.

```sql
-- Operaciones asigna y quita. Quitar es cerrar la fila: nada se borra ni se reabre.
create table driver_vehicle_assignments (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references drivers(id),
  vehicle_id uuid not null references vehicles(id),
  source text not null default 'manual',   -- 'viaje' si la creó la asignación de un viaje
  assigned_at timestamptz not null default now(),
  assigned_by uuid references profiles(id),
  unassigned_at timestamptz,
  unassigned_by uuid references profiles(id),
  created_at timestamptz not null default now()
);  -- una sola fila vigente por conductor y vehículo

-- La escribe solo un trigger sobre trips: se abre al aceptar y se cierra al finalizar.
create table vehicle_usage (
  trip_id uuid primary key references trips(id),
  request_id uuid not null references transport_requests(id),
  driver_id uuid not null references drivers(id),
  vehicle_id uuid not null references vehicles(id),
  origin_site_id uuid references sites(id),
  origin_name text,                        -- copia al aceptar, igual que las tres siguientes
  origin_address text,
  destination_site_id uuid references sites(id),
  destination_name text,
  destination_address text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  outcome trip_status,                     -- 'entregado' | 'no_entregado'
  created_at timestamptz not null default now()
);
```

### Solicitudes

```sql
create type request_status as enum
  ('enviada', 'aprobada', 'rechazada', 'en_ejecucion', 'completada', 'cancelada');

create table transport_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),
  created_by uuid not null references profiles(id),
  origin_site_id uuid references sites(id),
  origin_address text,
  destination_site_id uuid references sites(id),
  destination_address text,
  pickup_at timestamptz not null,
  cargo_description text not null,
  status request_status not null default 'enviada',
  reject_reason text,                                -- obligatorio si status = 'rechazada'
  created_at timestamptz not null default now()
);

create type contact_role as enum ('responsable_origen', 'responsable_destino', 'aviso');

create table request_contacts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references transport_requests(id) on delete cascade,
  role contact_role not null,
  name text not null,                                -- con al menos un carácter visible
  phone text not null                                -- ídem
);
```

### Viajes

```sql
create type trip_status as enum
  ('pendiente', 'asignado', 'aceptado', 'en_origen', 'en_transito',
   'en_destino', 'entregado', 'cerrado', 'rechazado', 'cancelado', 'no_entregado');

create table trips (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references transport_requests(id),
  client_id uuid not null references clients(id),   -- denormalizado para RLS
  code text not null unique,                         -- p.ej. V-0231
  status trip_status not null default 'pendiente',
  driver_id uuid references drivers(id),
  vehicle_id uuid references vehicles(id),
  creation_key text,                                 -- idempotencia de la creación (MVP-29); única, no vacía, inmutable
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Append-only: historial de transiciones. Lo escribe la base (trigger en trips);
-- un evento manual solo vale si es la siguiente transición real.
create table trip_events (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id),
  from_status trip_status,
  to_status trip_status not null,
  actor_id uuid references profiles(id),
  source text,                                       -- 'web' | 'app' | 'system'
  created_at timestamptz not null default now()
);

-- Historial de asignaciones del viaje (MVP-25). Lo mantiene un trigger de trips.
create table trip_assignments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id),
  driver_id uuid not null references drivers(id),
  vehicle_id uuid not null references vehicles(id),
  assigned_at timestamptz not null default now(),    -- la fija el servidor
  assigned_by uuid references profiles(id),          -- auth.uid(); nulo si actúa el rol de servicio
  released_at timestamptz,
  check (released_at is null or released_at >= assigned_at)
);
-- una asignación abierta por viaje
create unique index trip_assignments_one_open on trip_assignments (trip_id) where released_at is null;

create table incidents (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id),
  type text not null,
  description text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table trip_exceptions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id),
  rule text not null check (rule in ('salida', 'entrega')),  -- la regla que libera (MVP-29)
  reason text not null,                              -- con texto
  authorized_by uuid not null references profiles(id), -- perfil activo de operaciones
  created_at timestamptz not null default now()      -- la fija el servidor; la fila es inmutable
);
```

### Evidencia, enlaces y notificaciones

```sql
create type evidence_stage as enum ('salida', 'llegada', 'entrega', 'ruta');
create type evidence_kind  as enum ('foto', 'video', 'documento');

-- Append-only
create table evidence (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id),
  stage evidence_stage not null,
  kind evidence_kind not null,
  storage_path text not null unique, -- con texto; una ruta no se repite, ni entre viajes
  signer_name text,                 -- solo en el documento de la etapa entrega, con texto
  created_by uuid references profiles(id),
  created_at timestamptz not null default now() -- la fecha la pone el servidor
);

create table evidence_links (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id),
  token_hash text not null unique,  -- SHA-256 en hexadecimal minúscula (64); no se guarda el token
  expires_at timestamptz not null,  -- posterior a created_at
  revoked_at timestamptz,           -- solo pasa de nulo a la hora del servidor, una vez
  created_at timestamptz not null default now() -- la fecha la pone el servidor
);

create table link_accesses (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references evidence_links(id),
  accessed_at timestamptz not null default now()
);

create type notify_channel as enum ('whatsapp', 'email');
create type notify_event   as enum ('salida', 'llegada', 'entrega', 'bodega_alerta');
create type notify_status   as enum ('pendiente', 'enviado', 'fallido');

create table notifications (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid references trips(id), -- obligatorio salvo en la alerta de bodega
  channel notify_channel not null,
  event notify_event not null,
  recipient text not null,          -- con texto
  status notify_status not null default 'pendiente', -- lo calculan los intentos
  dedupe_key text not null unique,  -- idempotencia; con texto
  created_at timestamptz not null default now() -- la fecha la pone el servidor
);

-- Append-only
create table notification_attempts (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references notifications(id),
  status notify_status not null,    -- solo enviado o fallido
  error text,                       -- obligatorio, con texto, si el intento falló
  attempted_at timestamptz not null default now() -- la fecha la pone el servidor
);
```

### Bodega

```sql
create type warehouse_source as enum ('viaje', 'tercero');
create type warehouse_status as enum ('en_stock', 'despachado', 'resuelto');

create table warehouse_entries (
  id uuid primary key default gen_random_uuid(),
  source warehouse_source not null,
  trip_id uuid references trips(id),          -- si source = viaje
  owner_name text not null,                    -- dueño de la carga
  owner_rut text,
  owner_client_id uuid references clients(id), -- si aplica
  description text,
  entered_at timestamptz not null default now(), -- la fecha la pone el servidor
  threshold_days int not null default 7,       -- umbral de permanencia, mayor que 0
  status warehouse_status not null default 'en_stock',
  created_at timestamptz not null default now()
);

create table warehouse_entry_events (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references warehouse_entries(id),
  type text not null,                          -- ingreso | alerta | despachado | resuelto
  created_at timestamptz not null default now() -- la fecha la pone el servidor
);

create table warehouse_dispatches (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references warehouse_entries(id),
  dispatch_trip_id uuid not null references trips(id),
  created_at timestamptz not null default now()
);
```

### Posiciones (mapa, sin GPS real en el MVP)

```sql
create table trip_positions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id),
  lat double precision not null,
  lng double precision not null,
  recorded_at timestamptz not null default now(),
  source text not null default 'manual'       -- 'manual' | 'seed' | (futuro) 'gps'
);
```

## Row Level Security

Ver `AUTH_AND_ROLES.md` para el detalle de políticas. Resumen:
- **operaciones**: acceso completo.
- **cliente**: solo filas con su `client_id`.
- **conductor**: solo viajes donde es el conductor asignado, la evidencia/eventos de esos viajes, sus vehículos vigentes y su propio historial de asignaciones y usos.
- **enlace público de evidencia**: no usa sesión; se resuelve por función acotada que recibe el hash del token.

## Invariantes aplicadas por triggers/funciones

- Transiciones de `trips.status` validadas contra la máquina de estados (`TRIP_LIFECYCLE.md`).
- No se marca `en_transito` sin evidencia mínima de salida (4 fotos, 1 documento y 1 video de la etapa `salida`), salvo una excepción de `salida`.
- Por la API, un viaje solo nace `pendiente`; la clave `creation_key` evita duplicarlo en un reintento.
- No se marca `entregado` sin evidencia de entrega (documento + nombre del firmante), salvo una excepción de `entrega` autorizada.
- `trip_events`, `evidence`, `warehouse_entry_events` son append-only.
- Cada cambio de estado de un viaje (y su creación) inserta un `trip_event` por trigger, en la misma transacción. Un evento manual solo se acepta si su estado nuevo es el actual del viaje y su estado anterior es el último registrado.
- `trip_assignments` solo la escribe la base: abre una asignación al asignar (`asignado` a `en_destino`) y la cierra al cambiar conductor o vehículo, al volver a `pendiente` y al llegar a `entregado`, `no_entregado` o `cancelado`. Solo hay una abierta por viaje.
- Un sitio no cambia de cliente (`LT317`): `sites.client_id` no se modifica después de crearlo.
- Un viaje no se puede borrar: sus eventos y asignaciones son historial. Termina cancelado o cerrado.
- Una solicitud `rechazada` exige `reject_reason`; los contactos exigen nombre y teléfono con texto.
- La fecha de `evidence`, `evidence_links`, `notifications` y `notification_attempts` la pone el servidor al insertar. En la evidencia, la ruta tiene texto y es única, y el firmante solo vale en un documento de la etapa `entrega`.
- Un enlace de evidencia solo se puede revocar, una vez; no se borra, ni se alarga su vigencia, ni se cambia su hash o su viaje.
- El estado de una notificación lo calcula la base con cada intento (`enviado` o `fallido`); nadie lo edita. `enviado` es terminal: la base rechaza otro intento, también si dos llegan a la vez. Una notificación no se edita ni se borra.
- Un ingreso a bodega desde viaje exige el viaje, y uno de tercero no lo admite. Un viaje ingresa una sola vez y solo si está `entregado` o `cerrado`. La fecha de ingreso la pone el servidor; el origen, el viaje y las fechas no cambian, y un ingreso no se borra. El dueño y el RUT (si viene) llevan texto, y el umbral es mayor que 0.
- Un ingreso nace `en_stock`, y solo sale a `resuelto` (a mano) o a `despachado` (al crear su despacho); ambos son finales.
- Una carga se despacha una sola vez, solo desde `en_stock` y hacia un viaje distinto del de origen y que no esté `cancelado` ni `rechazado` (si se cancela después, el despacho se conserva). Crear el despacho pasa el ingreso a `despachado`, y los despachos son de solo inserción. Dos despachos, o un despacho y una resolución, a la vez dejan uno solo.
- Los eventos `ingreso`, `despachado` y `resuelto` de un ingreso los registra la base; solo la alerta puede insertarse a mano, y solo sobre una carga en stock.
- Un viaje asignado tiene conductor y un solo vehículo; si el vehículo no está asignado al conductor, se asigna solo. Una asignación que usa un viaje sin finalizar no se puede quitar.
- Un conductor y un vehículo tienen como máximo un viaje activo (`aceptado` a `en_destino`). Desde la aceptación no se cambian.
- `vehicle_usage` registra cada uso y no se puede reescribir.
- Solo un viaje `entregado` pasa a `cerrado`, y no se crea un viaje ya cerrado.
- La cuenta de un conductor con historial de vehículos (o de quien asignó un viaje o un vehículo) no se puede borrar: se desactiva.
- `updated_at` de `trips` se actualiza por trigger.
- Idempotencia de notificaciones vía `dedupe_key`.
