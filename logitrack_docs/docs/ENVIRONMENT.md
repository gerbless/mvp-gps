# Entorno, configuración y despliegue — LogiTrack MVP

Cubre las épicas **E1 (Infraestructura)** y parte de **E11 (Despliegue)**.

## Requisitos

- Node.js 24
- pnpm 12.26.0 (versión fijada en `packageManager`; se habilita con Corepack)
- Docker (para Supabase local)
- Supabase CLI 3.5.0 (incluida como dependencia de desarrollo; usar `pnpm exec supabase`)
- Cuentas: Supabase, Vercel, Twilio, Resend, Mapbox

## Proyecto Supabase remoto

| Dato | Valor |
|---|---|
| Nombre | `logitrack-mvp` |
| Project ref | `cfyioxksbnrpaoameqha` |
| Región | `sa-east-1` (São Paulo) |
| URL | `https://cfyioxksbnrpaoameqha.supabase.co` |
| Bucket de Storage | `evidence` (privado) |

Vincular la CLI con el proyecto:

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref cfyioxksbnrpaoameqha
```

Las keys no se guardan en el repositorio: viven en el gestor de secretos.

## Variables de entorno

Definir en `.env.local` (local) y en Vercel (producción). Nunca commitear valores reales; mantener `.env.example` actualizado.

| Variable | Dónde se usa | Descripción |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | cliente + servidor | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | cliente | Anon key (sujeta a RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions / servidor | Service role (omite RLS — **solo server-side**) |
| `SUPABASE_DB_URL` | migraciones/CI | Cadena de conexión para CLI |
| `TWILIO_ACCOUNT_SID` | Edge Function | Twilio |
| `TWILIO_AUTH_TOKEN` | Edge Function | Twilio |
| `TWILIO_WHATSAPP_FROM` | Edge Function | Remitente WhatsApp aprobado |
| `RESEND_API_KEY` | Edge Function | Resend |
| `RESEND_FROM_EMAIL` | Edge Function | Remitente de correo |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | cliente | Token público de Mapbox |
| `EVIDENCE_LINK_SECRET` | Edge Function | Secreto para firmar/hashear tokens de enlace |
| `APP_BASE_URL` | Edge Function | Base para construir enlaces (p. ej. subdominio Vercel) |

Regla: todo lo que empieza con `NEXT_PUBLIC_` es visible en el navegador; **nunca** poner secretos ahí. La `service_role` key y los tokens de terceros solo viven en Edge Functions / entorno de servidor.

## Setup local

```bash
corepack enable                   # habilita pnpm (una sola vez)
pnpm install
cp .env.example .env.local        # completar
pnpm db:start                     # Postgres, Auth, Storage locales
pnpm db:reset                     # aplica supabase/migrations + supabase/seed.sql
pnpm dev
```

Otros comandos: `pnpm db:status` y `pnpm db:stop`. La configuración está en `supabase/config.jsonc`; Analytics está desactivado en local.

Si el arranque falla con `all predefined address pools have been fully subnetted`, Docker no tiene rangos de red libres. Se puede crear la red del proyecto con un rango explícito (elegir uno sin uso):

```bash
docker network create --subnet 10.89.14.0/24 supabase_network_mvp-gps
```

`supabase start` imprime las credenciales locales (URL, anon key, service role). Usarlas en `.env.local` para desarrollo. `NEXT_PUBLIC_SUPABASE_ANON_KEY` admite la anon key o la publishable key.

Los clientes de Supabase están en `lib/supabase/`: `client.ts` para el navegador y `server.ts` para código de servidor.

Verificaciones: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` y `pnpm format:check`.

## Migraciones

- Viven en `supabase/migrations/`, versionadas y en orden.
- Crear una nueva: `pnpm exec supabase migration new <nombre>`.
- Una migración ya aplicada en remoto no se edita: la corrección va en una migración nueva.
- `pnpm db:reset` reconstruye la base local desde cero (migraciones + seed). Útil para probar que las migraciones son reproducibles.
- Toda la regresión SQL local de una vez (pruebas SQL, de concurrencia y de actualización, con el tiempo de cada fase): `bash supabase/tests/run-all.sh`. Es lo que ejecuta el CI (ver «CI mínimo»). Reinicia la base local al empezar y la deja en la última migración; con `--no-reset` parte de la base como está. Tarda unos 6 minutos; antes eran unos 49 (MVP-73).
- Las pruebas `*_upgrade_test.sh` no reinician `postgres`: cada una trabaja sobre su propia base clonada de una plantilla («la base antes de la migración»), que `supabase/tests/lib/clone.sh` construye una vez por versión y conjunto de migraciones y reutiliza después. Por eso se pueden correr solas o a la vez. Solo usan la base local.
- Probar las reglas del esquema sobre una base local recién reconstruida:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/state_machine_test.sql
```

Los casos 2, 4, 6, 8 y 9 deben terminar en `ERROR`; el resto debe completarse. La prueba deja datos: ejecutar `pnpm db:reset` después.

Las reglas de perfiles se comprueban solas y no dejan datos; deben terminar en `ALL PROFILE CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/profiles_test.sql
```

Los permisos de la API se comprueban igual y terminan en `ALL PERMISSION CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/api_permissions_test.sql
```

El alta de usuarios se comprueba igual y termina en `ALL ONBOARDING CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/onboarding_test.sql
```

El perfil propio y la marca de teléfono verificado (MVP-22) se comprueban igual y terminan en `ALL OWN PROFILE CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/own_profile_test.sql
```

Las altas simultáneas se comprueban con dos sesiones contra la base local; el script crea y elimina sus propios datos y termina en `ALL ONBOARDING CONCURRENCY CHECKS PASSED`:

```bash
bash supabase/tests/onboarding_concurrency_test.sh
```

La migración de alta (MVP-20) crea un índice único por nombre de organización. Antes de aplicarla a un proyecto con datos, esta consulta no debe devolver filas:

```sql
select lower(btrim(regexp_replace(name, '[[:space:]\u00a0]+', ' ', 'g'))), count(*)
from clients group by 1 having count(*) > 1;
```

Los maestros y el uso de vehículos (MVP-24) se comprueban igual y terminan en `ALL MASTER DATA CHECKS PASSED` y `ALL VEHICLE USAGE CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/masters_test.sql
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/vehicle_usage_test.sql
bash supabase/tests/vehicle_usage_concurrency_test.sh
```

Las reglas del viaje (MVP-29) terminan en `ALL TRIP RULE CHECKS PASSED` y `ALL TRIP RULES UPGRADE CHECKS PASSED`. La de actualización reinicia la base local:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/trip_rules_test.sql
bash supabase/tests/trip_rules_upgrade_test.sh
```

Las transiciones del viaje (MVP-38) terminan en `ALL TRIP TRANSITION CHECKS PASSED`, `ALL TRIP TRANSITION CONCURRENCY CHECKS PASSED` y `ALL TRIP TRANSITIONS UPGRADE CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/trip_transitions_test.sql
bash supabase/tests/trip_transitions_concurrency_test.sh
bash supabase/tests/trip_transitions_upgrade_test.sh
```

La asignación de conductor y vehículo (MVP-39) termina en `ALL ASSIGN TRIP CHECKS PASSED`, `ALL ASSIGN TRIP CONCURRENCY CHECKS PASSED` y `ALL ASSIGN TRIP UPGRADE CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/assign_trip_test.sql
bash supabase/tests/assign_trip_concurrency_test.sh
bash supabase/tests/assign_trip_upgrade_test.sh
```

Las incidencias y las excepciones autorizadas (MVP-41) terminan en `ALL INCIDENT AND EXCEPTION CHECKS PASSED`, `ALL INCIDENT AND EXCEPTION CONCURRENCY CHECKS PASSED` y `ALL INCIDENT AND EXCEPTION UPGRADE CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/incidents_exceptions_test.sql
bash supabase/tests/incidents_exceptions_concurrency_test.sh
bash supabase/tests/incidents_exceptions_upgrade_test.sh
```

La lectura del detalle del viaje (MVP-40: eventos, evidencia y archivos por rol) termina en `ALL TRIP DETAIL ACCESS CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/trip_detail_access_test.sql
```

El RUT del cliente (MVP-30) termina en `ALL CLIENT RUT CHECKS PASSED` y `ALL CLIENT RUT UPGRADE CHECKS PASSED`. La de actualización reinicia la base local:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/client_rut_test.sql
bash supabase/tests/client_rut_upgrade_test.sh
```

Antes de aplicar la migración de MVP-30 a un proyecto con datos, esta consulta no debe devolver filas. Cada cliente sin RUT chileno válido se completa a mano; si no, la migración se detiene (`LT318`). Los RUT válidos escritos con puntos o con `k` minúscula se dejan en su forma canónica solos. Despliega primero la función `onboard-user`: valida el RUT antes de crear la cuenta.

Esa consulta está en `supabase/tests/client_rut_preflight.sql`. No necesita nada de la migración, así que corre antes de aplicarla y es de solo lectura; lista cada cliente (`id`, nombre y RUT) que detendría la migración:

```bash
node_modules/.bin/supabase db query --remote --read-only -f supabase/tests/client_rut_preflight.sql -o json
```

Para probarla en local: `docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/client_rut_preflight.sql`.

Antes de aplicar la migración de MVP-29 a un proyecto con datos, esta consulta debe devolver 0 (cada excepción existente exige decidir a mano qué regla libera; si no, la migración se detiene):

```sql
select count(*) from trip_exceptions;
```

Antes de aplicar las migraciones de MVP-24 a un proyecto con datos, estas consultas no deben devolver filas:

```sql
select d.id from drivers d join profiles p using (id) where p.role <> 'conductor';
select id from clients where name !~ '\S' union all select id from sites where name !~ '\S';
select upper(regexp_replace(plate, '[^[:alnum:]]', '', 'g')), count(*) from vehicles group by 1 having count(*) > 1;
select id from vehicles where plate !~ '[[:alnum:]]';
select id from sites where (lat is null) <> (lng is null) or lat not between -90 and 90 or lng not between -180 and 180;
select id from trips where status not in ('pendiente', 'cancelado', 'rechazado') and (driver_id is null or vehicle_id is null);
select driver_id, count(*) from trips where status in ('aceptado', 'en_origen', 'en_transito', 'en_destino') group by 1 having count(*) > 1;
select vehicle_id, count(*) from trips where status in ('aceptado', 'en_origen', 'en_transito', 'en_destino') group by 1 having count(*) > 1;
select t.id from trips t where t.status = 'cerrado'
  and not exists (select 1 from trip_events e where e.trip_id = t.id and e.to_status in ('entregado', 'no_entregado'))
  and not exists (select 1 from evidence v where v.trip_id = t.id and v.stage = 'entrega' and v.kind = 'documento' and v.signer_name <> '');
```

Las solicitudes y el historial de viajes (MVP-25) terminan en `ALL REQUEST CHECKS PASSED` y `ALL TRIP HISTORY CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/requests_test.sql
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/trip_history_test.sql
bash supabase/tests/trip_history_upgrade_test.sh
```

La última prueba aplica la migración sobre datos creados antes de ella y termina en `ALL TRIP HISTORY UPGRADE CHECKS PASSED`. Reinicia la base local varias veces, así que no se corre con datos que se quieran conservar.

Antes de aplicar la migración de MVP-25 a un proyecto con datos, estas consultas no deben devolver filas:

```sql
select id from transport_requests where status = 'rechazada' and (reject_reason is null or reject_reason !~ '\S');
select id from request_contacts where name !~ '\S' or phone !~ '\S';
```

La evidencia, los enlaces y las notificaciones (MVP-26) terminan en `ALL EVIDENCE INTEGRITY CHECKS PASSED`, `ALL EVIDENCE LINK CHECKS PASSED`, `ALL NOTIFICATION DELIVERY CHECKS PASSED`, `ALL NOTIFICATION CONCURRENCY CHECKS PASSED` y `ALL EVIDENCE AND NOTIFICATION UPGRADE CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/evidence_integrity_test.sql
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/evidence_links_test.sql
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/notification_delivery_test.sql
bash supabase/tests/notification_concurrency_test.sh
bash supabase/tests/evidence_notifications_upgrade_test.sh
```

La última reinicia la base local varias veces, como la de MVP-25.

Antes de aplicar la migración de MVP-26 a un proyecto con datos, estas consultas no deben devolver filas:

```sql
select id from evidence where storage_path !~ '\S' or (signer_name is not null and not (stage = 'entrega' and kind = 'documento' and signer_name ~ '\S'));
select storage_path from evidence group by storage_path having count(*) > 1;
select id from evidence_links where token_hash !~ '^[0-9a-f]{64}$' or expires_at <= created_at;
select id from notifications where recipient !~ '\S' or dedupe_key !~ '\S' or (event <> 'bodega_alerta' and trip_id is null);
select id from notification_attempts where status = 'pendiente' or (status = 'fallido' and coalesce(error !~ '\S', true));
```

La bodega (MVP-27) termina en `ALL WAREHOUSE ENTRY CHECKS PASSED`, `ALL WAREHOUSE DISPATCH CHECKS PASSED`, `ALL WAREHOUSE HISTORY CHECKS PASSED`, `ALL WAREHOUSE CONCURRENCY CHECKS PASSED` y `ALL WAREHOUSE UPGRADE CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/warehouse_entries_test.sql
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/warehouse_dispatches_test.sql
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/warehouse_history_test.sql
bash supabase/tests/warehouse_concurrency_test.sh
bash supabase/tests/warehouse_upgrade_test.sh
```

La última reinicia la base local varias veces y tarda unos minutos.

Antes de aplicar la migración de MVP-27 a un proyecto con datos, estas consultas no deben devolver filas:

```sql
select id from warehouse_entries where (source = 'viaje') <> (trip_id is not null) or owner_name !~ '\S' or (owner_rut is not null and owner_rut !~ '\S') or threshold_days <= 0;
select trip_id from warehouse_entries where trip_id is not null group by trip_id having count(*) > 1;
select e.id from warehouse_entries e join trips t on t.id = e.trip_id where t.status not in ('entregado', 'cerrado');
select entry_id from warehouse_dispatches group by entry_id having count(*) > 1;
select d.id from warehouse_dispatches d join warehouse_entries e on e.id = d.entry_id where e.trip_id = d.dispatch_trip_id;
select e.id from warehouse_entries e where (e.status = 'despachado') <> exists (select 1 from warehouse_dispatches d where d.entry_id = e.id);
select id from warehouse_entry_events where type not in ('ingreso', 'alerta', 'despachado', 'resuelto');
```

Aplicar en remoto (requiere `pnpm exec supabase login` y `pnpm exec supabase link`):

```bash
pnpm db:push:dry                   # lista las migraciones pendientes, sin aplicar
pnpm exec supabase db push --remote         # aplica al proyecto remoto
pnpm exec supabase migration list --remote  # compara el historial local y remoto
```

**Nunca** ejecutar `db reset` contra el remoto: borra los datos y las cuentas.

El aislamiento por rol y cliente y el enlace público de evidencia (MVP-28) terminan en `ALL RLS ISOLATION CHECKS PASSED` y `ALL EVIDENCE LINK RESOLUTION CHECKS PASSED`:

```bash
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/rls_isolation_test.sql
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < supabase/tests/evidence_link_resolution_test.sql
```

Esta consulta lista las tablas de `public` que aún tienen un permiso de `anon`, `TRUNCATE` de `service_role` o no tienen RLS. Antes de aplicar la migración de MVP-28 a un proyecto con datos, sirve para ver qué se retira; después de aplicarla no debe devolver filas:

```sql
select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and (has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
    or has_table_privilege('service_role', c.oid, 'TRUNCATE')
    or not c.relrowsecurity);
```

## Supabase Auth

### Invitar un usuario de prueba en local

1. `pnpm db:start` y `pnpm dev` (abrir `http://127.0.0.1:3000`, el mismo host que `site_url`).
2. En Studio (`http://127.0.0.1:54323`), Authentication → Users → Invite user.
3. Abrir el correo en la bandeja de pruebas (`http://127.0.0.1:54324`) y seguir el enlace.

Los cambios en `supabase/config.jsonc` requieren `pnpm db:stop` y `pnpm db:start`.

### Configuración del proyecto remoto

`supabase/config.jsonc` describe el entorno local. En el panel de `logitrack-mvp` (Authentication) debe quedar:

| Ajuste | Valor |
|---|---|
| Allow new users to sign up | Desactivado |
| Allow anonymous sign-ins | Desactivado |
| Proveedor Email | Activado |
| Minimum password length | `8` |
| Require current password when updating | Activado |
| Secure password change | Activado |
| Site URL | `https://logitrack-mvp.vercel.app` |
| Plantilla "Invite user" (asunto) | `Te invitaron a LogiTrack` |
| Plantilla "Invite user" (contenido) | `supabase/templates/invite.html` |
| Plantilla "Reset password" (asunto) | `Crea tu contraseña de LogiTrack` |
| Plantilla "Reset password" (contenido) | `supabase/templates/recovery.html` |

La plantilla "Reset password" debe quedar configurada **antes** de desplegar `resend-invitation`: con la plantilla por defecto la función informa el envío, pero el enlace no permite crear la contraseña y la aplicación no puede detectarlo. Comprobarlo con un reenvío a una cuenta de prueba cuyo enlace ya se abrió: el correo debe apuntar a `/auth/confirm?...&type=recovery`.

No ejecutar `supabase config push` sin revisar el diff: enviaría también los valores locales, como `site_url`.

El correo integrado de Supabase solo entrega a miembros del equipo de la organización y con un límite bajo por hora, y el panel no deja editar las plantillas sin SMTP propio. `logitrack-mvp` envía por SMTP de Resend (Authentication → Emails → SMTP Settings):

| Ajuste | Valor |
|---|---|
| Host | `smtp.resend.com` |
| Puerto | `465` |
| Usuario | `resend` |
| Contraseña | API key de Resend, solo en el panel |
| Remitente | Una dirección de un dominio verificado en Resend |

El límite de envío de correos de Auth está en **100 por hora** (Authentication → Rate Limits; con SMTP propio el valor por defecto es 30). La cuota del plan de Resend se aplica aparte.

`supabase/config.jsonc` declara `email_sent: 2` para local: un `supabase config push` lo llevaría también al remoto.

## Edge Functions

- Viven en `supabase/functions/<nombre>/index.ts`, cada una con su `deno.json` y su entrada en `functions` de `supabase/config.jsonc`.
- La lógica va en módulos sin dependencias de Deno (por ejemplo `handler.ts`) para probarla con `pnpm test`.
- Desarrollo: `pnpm db:start` sirve las funciones; tras crear una nueva hay que reiniciar (`pnpm db:stop` y `pnpm db:start`).
- Despliegue: `pnpm exec supabase functions deploy <nombre>` (requiere `supabase login` y `supabase link`). Aplicar antes las migraciones que la función necesita.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` los entrega la plataforma: no se configuran.
- Funciones actuales: `onboard-user` (alta de usuarios, MVP-20) y `resend-invitation` (reenvío de acceso, MVP-70; reutiliza la comprobación de `onboard-user`).
- Secretos: `supabase secrets set KEY=valor` (no usar `.env` del frontend para secretos de funciones).

## Storage

- Crear buckets privados para evidencia (p. ej. `evidence`). Ver `EVIDENCE_AND_STORAGE.md`.
- Políticas de acceso por RLS de Storage; nada público por defecto.

## Despliegue (Vercel)

| Dato | Valor |
|---|---|
| Equipo | `ger-bless-projects` |
| Proyecto | `logitrack-mvp` |
| Repositorio | `gerbless/mvp-gps` |
| Rama de producción | `main` |
| Región de funciones | `gru1` (São Paulo), definida en `vercel.json` |
| URL de producción | `https://logitrack-mvp.vercel.app` |

Cada push a `main` despliega en producción; las demás ramas generan despliegues de vista previa.

Variables configuradas en Production y Preview:

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave publicable |
| `ENABLE_EXPERIMENTAL_COREPACK` | Valor `1`: compila con la versión de pnpm de `packageManager` |

`SUPABASE_SERVICE_ROLE_KEY` y las claves de terceros se agregan solo cuando exista código que las use. Los despliegues de vista previa usan el mismo proyecto Supabase que producción: revisarlo antes de cargar datos reales.

Para revertir, restaurar un despliegue anterior en Vercel o revertir el commit.

Las Edge Functions y la base se despliegan en Supabase (no en Vercel). El frontend en Vercel apunta al proyecto Supabase de producción vía variables de entorno.

## CI mínimo

- GitHub Actions (`.github/workflows/ci.yml`) corre, en cada PR y en cada push a `main`, dos jobs en paralelo:
  - `checks`: lint, formato, tipos, pruebas y build de la aplicación.
  - `database` (MVP-72): levanta la base local de Supabase en el runner (`pnpm exec supabase start`) y ejecuta `bash supabase/tests/run-all.sh`, el mismo comando que en local: aplica las migraciones y el seed sobre una base nueva y corre las pruebas SQL, de concurrencia y de actualización. Una prueba nueva en `supabase/tests/` con el nombre de siempre (`*_test.sql`, `*_concurrency_test.sh`, `*_upgrade_test.sh`) corre sola, sin tocar el workflow.
- Ninguno usa secretos ni se conecta al proyecto remoto de Supabase: todo ocurre en contenedores del runner.
- Un PR cuyo **título** empieza con `docs(` (por ejemplo, el de archivo de OpenSpec) omite los dos jobs: un job omitido cuenta como aprobado para los checks requeridos, así que se puede mergear. Al renombrar un PR dentro o fuera de `docs(` el CI se vuelve a evaluar. Los push a `main` siempre corren el CI completo. Úsalo solo en PR que no cambian código ni migraciones: un PR `docs(` que toque código se mergea sin lint, pruebas ni regresión de base de datos.
- Cuando una prueba de base de datos falla, el registro del job muestra el log completo de esa prueba bajo `===== <archivo> =====` (con la variable `CI` definida, que GitHub Actions define sola) y después el resumen de fallos. Para reproducirlo en local: `bash supabase/tests/run-all.sh` (o `CI=true bash supabase/tests/run-all.sh` para ver también los logs) y, para una sola prueba, el `docker exec` o `bash` de su sección.
- Si `pnpm db:start` falla en local al bajar una imagen que no existe, mira `supabase/.temp/` (estado de `supabase link`, fuera de git): fija las versiones de los servicios a las del proyecto remoto, y el CI no lo tiene.

## Trámites con plazo (iniciar en la semana 1)

- **Twilio + Meta**: verificación de número y **aprobación de plantillas de WhatsApp** (tarda días). Mientras tanto, usar el **sandbox de Twilio** para desarrollo.
- **Mapbox**: crear token público.
- **Resend**: para el demo basta el dominio de pruebas; para el piloto, verificar dominio propio (SPF/DKIM).
