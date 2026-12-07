# Autenticación, roles y permisos — LogiTrack MVP

Cubre la épica **E2 (Autenticación, usuarios y roles)** y las políticas RLS de **E3**.

## Autenticación

- **Supabase Auth** con email + contraseña.
- **Sin autorregistro abierto**: los usuarios se crean por invitación desde Operaciones.
- Al dar de alta un usuario, Supabase Auth envía una invitación y la persona define su contraseña.
- Sesión con JWT en cookies; el servidor la renueva en `proxy.ts` (MVP-23).
- Cerrar sesión termina la sesión de ese dispositivo.

### Flujo implementado (MVP-18)

| Ruta | Función |
|---|---|
| `/login` | Inicio de sesión con email y contraseña |
| `/auth/confirm` | Valida el `token_hash` de la invitación o del enlace para crear la contraseña (`type=invite` o `recovery`) y crea la sesión |
| `/auth/set-password` | La persona invitada crea su contraseña (mínimo 8 caracteres) |
| `/auth/change-password` | Cambia la contraseña de una cuenta activa pidiendo la actual |
| `/` | Lleva a cada persona con perfil activo a su área; sin sesión o sin rol vigente muestra el estado |
| `/ops`, `/cliente`, `/conductor` | Inicio y navegación de cada rol (MVP-21) |
| `/ops/users/new` | Operaciones da de alta un usuario y envía la invitación (MVP-20) |
| `/ops/users`, `/ops/users/<id>` | Operaciones lista, edita, desactiva, reactiva y reenvía el acceso (MVP-70) |
| `/ops/profile`, `/cliente/profile`, `/conductor/profile` | «Mi perfil»: datos propios y edición de nombre y teléfono (MVP-22) |

- La lógica vive en `lib/auth/`; la plantilla del correo, en `supabase/templates/invite.html`.
- El autorregistro está desactivado (`auth.enable_signup = false`).
- Cambiar la contraseña de una cuenta activa exige la contraseña actual (`require_current_password`); la sesión de una invitación queda exenta.
- Un fallo del servicio no se informa como credenciales o enlace inválidos: se pide reintentar.
- Cada fallo del servicio queda en el log del servidor como `Auth service failure`, solo con la operación, el nombre y el estado del error.
- Un enlace inválido, vencido o usado lleva a `/login` con un aviso. El enlace es de un solo uso: un filtro de correo que lo abra antes que la persona lo deja usado.
- Los correos de Auth salen por SMTP propio (Resend), con un límite de 100 por hora (MVP-68, ver `ENVIRONMENT.md`).

## Manejo de la sesión (MVP-23)

- `proxy.ts` (`lib/supabase/proxy.ts`) renueva la sesión antes de cada página y guarda las cookies nuevas, con cabeceras que impiden almacenar la respuesta. Solo renueva: no decide accesos.
- No consulta a Auth si la petición no trae sesión, y no se ejecuta en `/auth/confirm` ni en archivos estáticos.
- Una sesión que Auth rechaza con un código propio se elimina de las cookies; una página protegida lleva a `/login?error=expired`.
- Ante una falla (red, solicitudes concurrentes, límite, error del servidor, respuesta sin código o más de 5 s sin respuesta completa) las cookies se conservan. El proxy hace un solo intento. Las acciones enviadas siguen la misma regla (`lib/supabase/server.ts`); solo «Cerrar sesión» quita la sesión de todas formas.
- «Cerrar sesión» usa el alcance `local`: las demás sesiones de la persona siguen abiertas. Si Auth no responde, el dispositivo queda sin sesión y `/login` avisa que no se pudo confirmar.
- Quien pierda un dispositivo debe cambiar la contraseña (revoca las demás sesiones) o pedir que desactiven la cuenta (ver «Administración de usuarios»).
- No hay cliente de Supabase en el navegador renovando la sesión, ni límites de duración o inactividad.

## Alta de usuarios (MVP-20)

La pantalla `/ops/users/new` envía los datos a la Edge Function `onboard-user` (`supabase/functions/onboard-user/`), que es la única que decide:

1. Exige la sesión de un perfil `operaciones` activo.
2. Valida los datos: email, nombre y rol; para `cliente`, una organización existente o el nombre de una nueva con su RUT chileno (obligatorio y válido; se guarda canónico); para `conductor`, teléfono en formato internacional (`+56912345678`).
3. Busca si el email ya tiene cuenta (`account_id`). Es necesario comprobarlo antes: Auth, al invitar una cuenta pendiente, devuelve esa misma cuenta. Si la tiene, `release_orphan_account` la elimina solo cuando no tiene perfil, nunca fue activada, no está bloqueada y tiene más de 5 minutos, y el alta continúa (cada eliminación queda en el log de la función con el id de la cuenta y de la petición); si no, la rechaza.
4. Envía la invitación y llama a `onboard_user_records`, que crea organización, perfil y conductor en una transacción.
5. Si ese paso falla, o la invitación no da una respuesta clara pero la cuenta existe, la descarta con `discard_account`. Esa función comprueba y elimina en una sola operación, con el mismo bloqueo por cuenta que el guardado, así que nunca elimina una cuenta con perfil. Además, solo la elimina la petición que la creó (`onboarding_request` en los metadatos de la invitación).

- Las funciones SQL `account_id`, `release_orphan_account`, `discard_account`, `organization_name_taken` y `onboard_user_records` solo las puede ejecutar `service_role`.
- El nombre de una organización es único sin distinguir mayúsculas ni espaciado (`organization_key`, índice `clients_name_unique`).
- Si el descarte falla (`discard-account` o `undo-invitation`), la pantalla avisa un alta incompleta y la función registra `Onboarding failure`. También puede quedar una cuenta sin perfil si la función se interrumpe después de invitar.

### Cuentas sin perfil (MVP-69)

- Las invitaciones se envían **solo desde `/ops/users/new`**, que exige un rol. No invitar desde el panel de Supabase: esa cuenta queda sin perfil ni permisos. No se puede impedir técnicamente a quien administra el proyecto.
- Si queda una cuenta sin perfil y nunca se activó, basta dar de alta el mismo email pasados 5 minutos: se reemplaza y se invita de nuevo (el enlace anterior deja de servir).
- Si ya se activó o está bloqueada, no se elimina: la pantalla avisa que no tiene perfil y hay que resolverlo a mano.
- Cuentas sin perfil en un proyecto:

```sql
select u.id, u.email, u.created_at, u.last_sign_in_at
from auth.users u left join public.profiles p on p.id = u.id
where p.id is null;
```

- La migración `20261205200000_release_orphan_accounts.sql` debe estar aplicada antes de desplegar `onboard-user`.

## Administración de usuarios (MVP-70)

- La lista, la edición y el cambio de estado son funciones SQL (`list_users`, `admin_update_user`, `set_user_active`) que solo responden a un perfil `operaciones` activo. Operaciones ya no puede escribir perfiles ajenos directamente por la API (se eliminó `profiles_ops_write`).
- Se editan nombre, teléfono y, para un Cliente, su organización. El email y el rol no se editan, y los usuarios no se eliminan: se desactivan.
- Desactivar pone `profiles.active = false`: la cuenta puede ingresar, pero no tiene permisos y ve que está desactivada.
- Estados: **invitado** (todavía no eligió su contraseña), **activo** y **desactivado**. Abrir el enlace no basta: Auth guarda entonces una contraseña aleatoria con el email sin confirmar, y `profiles.password_pending` la marca como pendiente hasta que la persona elige la suya.
- «Reenviar invitación» (Edge Function `resend-invitation`): si el email no está confirmado, repite la invitación; si el enlace ya se abrió, envía un enlace para crear la contraseña (plantilla `recovery.html`). No envía nada a cuentas activadas o desactivadas.
- Siempre queda al menos un perfil `operaciones` activo que puede ingresar (contraseña elegida, email confirmado, cuenta sin eliminar ni bloquear): lo exigen triggers en `profiles` y `auth.users`, también desde el panel.
- Al crear un perfil a mano (como el primer Operaciones), la persona debe haber elegido antes su contraseña: si solo abrió el enlace, figurará como activa sin poder ingresar. Lo mismo ocurre con las cuentas que abrieron su enlace sin elegirla antes de esta migración; conviene revisarlas al aplicarla.
- La aplicación no ofrece recuperar contraseñas: `/auth/confirm` solo acepta un enlace `recovery` si la cuenta todavía no eligió la suya (`own_password_pending`); en otro caso cierra la sesión recién creada. La API pública de Auth sigue permitiendo a quien controle el correo cambiar la contraseña sin pasar por la aplicación.

## Perfil propio (MVP-22)

- Cada persona ve nombre, email, rol, teléfono y su estado; el cliente, además, su organización; el conductor, su vehículo asignado (solo lectura; se asigna con MVP-32).
- Solo se editan nombre y teléfono, mediante la función `update_own_profile`, que actúa sobre `auth.uid()` con perfil activo y valida los datos. No hay política de actualización propia: permitiría cambiar cualquier columna, incluido el rol.
- Códigos de rechazo: `LT101` nombre inválido, `LT102` conductor sin teléfono, `LT103` formato de teléfono, `42501` sin perfil activo.
- La regla del teléfono está en la base y en `onboard-user`; `lib/users/profile.test.ts` falla si dejan de coincidir.
- `profiles.phone_verified_at` queda preparada para la verificación por WhatsApp (MVP-71). Cualquier cambio de teléfono la borra y los roles `anon` y `authenticated` no pueden ponerla; solo el servidor.
- La migración `20261205180000_own_profile.sql` debe estar aplicada en el proyecto antes de desplegar la aplicación.

## Roles

Tres roles (enum `user_role`), cada uno con cuenta propia:

| Rol | Quién es | Alcance |
|---|---|---|
| `operaciones` | Equipo interno de la empresa de transporte | Ve y gestiona todo |
| `cliente` | Usuario de la empresa que solicita transporte (p. ej. Besalco) | Solo datos de su `client_id` |
| `conductor` | Conductor que ejecuta viajes | Solo sus viajes asignados |

El rol y el `client_id` viven en `profiles`. Una persona puede, en teoría, tener más de un rol en el producto completo; en el MVP se asume un rol por usuario.

### Reglas de perfiles (MVP-19)

- `client_id` es obligatorio para el rol `cliente` y está prohibido en los demás (restricción `profiles_client_matches_role`).
- Un perfil con `active = false` no tiene rol: `app_role()` y `app_client_id()` devuelven nulo. La persona solo puede leer su propio perfil.
- No se crea ningún perfil automáticamente. Una cuenta sin perfil no tiene permisos y la portada se lo avisa. El alta desde la aplicación crea cuenta y perfil juntos (MVP-20); las cuentas creadas desde el panel quedan sin perfil (ver «Cuentas sin perfil»).
- La aplicación lee el perfil con `readProfile` (`lib/auth/profile.ts`) y la sesión de la persona.

- `trip_has_exception()` solo responde a `operaciones` y al servidor; `anon` no puede ejecutarla. `app_is_trip_driver()` exige un conductor activo. Las transiciones de un conductor van por `transition_trip()` con su propia sesión: la validación del salto consulta las excepciones como dueño de la base (`trip_exception_on_file`, que nadie llama desde la API), así que una excepción autorizada libera al conductor sin que él pueda saber si existe. Quién mueve cada transición lo decide la guarda `guard_trip_transition_actor` según el rol de la sesión (ver `TRIP_LIFECYCLE.md`).
- Las funciones `security definer` fijan `search_path = public, pg_temp`, y los roles `anon` y `authenticated` no tienen `TRUNCATE` sobre las tablas.

Antes de aplicar estas migraciones a un proyecto con datos, esta consulta no debe devolver filas:

```sql
select id, role, client_id from profiles where (role = 'cliente') <> (client_id is not null);
```

Las tablas de `public` deben crearse como `postgres` (migraciones o SQL Editor): la revocación por defecto de `TRUNCATE` solo alcanza a ese dueño y la plataforma no permite cambiar la de `supabase_admin`. Tras migrar, esta consulta no debe devolver filas:

```sql
select tablename, tableowner from pg_tables
where schemaname = 'public'
  and (tableowner <> 'postgres'
    or has_table_privilege('anon', format('public.%I', tablename), 'TRUNCATE')
    or has_table_privilege('authenticated', format('public.%I', tablename), 'TRUNCATE'));
```

Asignar el primer perfil de Operaciones (SQL Editor del proyecto, reemplazando el email y el nombre):

```sql
insert into profiles (id, full_name, role)
select id, 'Nombre Apellido', 'operaciones' from auth.users where email = 'persona@ejemplo.com';
```

## Matriz de permisos

| Acción | operaciones | cliente | conductor |
|---|---|---|---|
| Gestionar usuarios | ✅ | ❌ | ❌ |
| Clientes y sitios | ✅ | ❌ | ❌ |
| Conductores y vehículos | ✅ | ❌ | ❌ |
| Crear solicitud | ✅ | ✅ | ❌ |
| Aprobar / rechazar solicitud | ✅ | ❌ | ❌ |
| Asignar viaje | ✅ | ❌ | ❌ |
| Aceptar / rechazar viaje | ❌ | ❌ | ✅ |
| Capturar evidencia y marcar hitos | ❌ | ❌ | ✅ |
| Ver viajes | todos | de su cliente | propios |
| Cerrar viaje / revocar enlaces | ✅ | ❌ | ❌ |
| Autorizar excepciones | ✅ | ❌ | ❌ |
| Ver mapa | todos | sus viajes en tránsito | ❌ |
| Gestionar bodega | ✅ | ❌ | ❌ |

## Guardas en el frontend

- Cada página de un área (`/ops`, `/cliente`, `/conductor`) llama a `requireRole` (`lib/auth/guard.ts`): sin sesión lleva a `/login`; con otro rol, sin perfil o desactivada, a `/`; si el servicio falla, pide recargar sin redirigir.
- El layout del área pinta la navegación y usa la misma guarda, pero no la reemplaza: los layouts no se vuelven a ejecutar al navegar. `tests/role-areas.test.tsx` falla si una página de un área queda sin guarda.
- La navegación de cada rol está en `lib/auth/areas.ts` y lista solo pantallas que existen.
- `proxy.ts` solo renueva la sesión (MVP-23); no reemplaza ninguna guarda.
- El frontend es una capa de UX, **no** la de seguridad: la autorización real la da RLS.

## Row Level Security (patrón)

Habilitar RLS en todas las tablas de negocio y definir políticas. El `role` y el `client_id` se obtienen del perfil del usuario autenticado (`auth.uid()`).

Las políticas usan cuatro helpers `security definer` (`app_role()`, `app_client_id()`, `app_is_trip_client(trip_id)` y `app_is_trip_driver(trip_id)`); un perfil desactivado o sin perfil no tiene rol. Idea de cada uno:

```sql
-- Devuelve el rol del usuario actual
create or replace function app_role() returns user_role
language sql stable security definer set search_path = public, pg_temp as $$
  select role from profiles where id = auth.uid() and active
$$;

-- Devuelve el client_id del usuario actual (null si no es cliente)
create or replace function app_client_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select client_id from profiles where id = auth.uid() and active
$$;
```

Ejemplos de políticas:

```sql
-- trips: operaciones ve todo; cliente ve lo suyo; conductor ve lo asignado
alter table trips enable row level security;

create policy trips_ops_all on trips
  for all using (app_role() = 'operaciones') with check (app_role() = 'operaciones');

create policy trips_cliente_select on trips
  for select using (app_role() = 'cliente' and client_id = app_client_id());

create policy trips_conductor_select on trips
  for select using (
    app_role() = 'conductor'
    and driver_id = auth.uid()
  );
```

```sql
-- transport_requests: cliente solo las suyas
create policy requests_cliente on transport_requests
  for select using (app_role() = 'cliente' and client_id = app_client_id());

-- (la versión real, MVP-28, añade: estado 'enviada', sin motivo de rechazo y sitios propios)
create policy requests_cliente_insert on transport_requests
  for insert with check (
    app_role() = 'cliente' and client_id = app_client_id()
    and created_by = auth.uid() and status = 'enviada' and reject_reason is null
  );
```

```sql
-- evidence: el conductor solo inserta en sus viajes; nadie actualiza/borra
create policy evidence_conductor_insert on evidence
  for insert with check (
    app_role() = 'conductor'
    and exists (select 1 from trips t where t.id = trip_id and t.driver_id = auth.uid())
  );
-- (sin políticas de update/delete => inmutable para usuarios)
```

Reglas añadidas en MVP-28, comprobadas por `supabase/tests/rls_isolation_test.sql`:

- Un cliente solo crea solicitudes en estado `enviada`, sin motivo de rechazo y con sitios de su propia organización; aprobar o rechazar es de Operaciones.
- Un conductor registra incidencias solo de sus viajes y a su propio nombre, igual que la evidencia. Desde MVP-41 lo hace con `register_incident`: `incidents` y `trip_exceptions` ya no se escriben por la API (solo lectura por RLS: Operaciones todo, el conductor las incidencias de sus viajes) y la función fija el autor con `auth.uid()`.
- `anon` no tiene ningún permiso sobre las tablas de `public` (entra solo por Edge Functions o funciones `security definer`), y `service_role` no tiene `TRUNCATE`, que salta RLS y los triggers por fila. Ambos ajustes valen también para las tablas que se creen después.
- Toda tabla de `public` debe tener RLS habilitado: la prueba de aislamiento falla si una no lo tiene.

### Tablas nuevas: decidir RLS según el dato y quién lo usa

Toda tabla nueva evalúa su RLS, sus permisos y sus políticas antes de mergearse, con las mismas reglas de arriba. No hay una plantilla única: la decisión depende del dato que guarda y de quién lo usa. Respóndelo en el PR:

1. **¿Qué dato guarda y cuán sensible es?** Datos personales, de contacto o de ubicación se exponen al mínimo; un maestro sin datos personales puede ser más abierto.
2. **¿Quién lo lee?** Solo Operaciones, también el cliente (¿por organización, o solo en ciertos estados?), también el conductor (¿solo en sus viajes?), o nadie salvo el servidor. Cada lector es una política `for select` con su condición de rol y de pertenencia, apoyada en `app_role()`, `app_client_id()`, `app_is_trip_client()` o `app_is_trip_driver()`.
3. **¿Quién lo escribe y por qué camino?** Una política de `insert` solo si la persona debe escribir directamente, validando rol, pertenencia y autoría (`created_by = auth.uid()`) y los estados que no puede fijar. Si la regla tiene efectos o estados, va por una Edge Function con `service_role` y la tabla queda sin política de escritura.
4. **¿Es inmutable?** Evidencia, eventos y accesos no se actualizan ni se borran: sin políticas de `update` o `delete`, más un trigger `prevent_mutation` si el servidor también debe respetarlo.
5. **¿Cómo se aísla?** Lleva `client_id` (denormalizado, como en `trips`) o una clave que permita derivarlo, para que la política no necesite joins costosos ni abra datos de otro cliente aunque se manipule un identificador.
6. **Permisos de tabla.** `anon` no recibe nada y `service_role` no recibe `TRUNCATE` (ya es así por defecto; no lo revierta una migración). Si algo debe ser público, va por una función `security definer` con `search_path = public, pg_temp`, `execute` solo para quien corresponde y un resultado que no incluya más de lo necesario, como `resolve_evidence_link`.
7. **Prueba.** Agregar los casos de la tabla a `rls_isolation_test.sql`: lo que ve y lo que no ve cada rol, el intento con un identificador ajeno y las escrituras que debe rechazar. Una tabla sin política es válida (nadie la lee salvo el servidor) si es la decisión, y se anota en el PR.

Notas:
- Las escrituras que cambian estado del viaje pasan por `transition_trip()` (función `security definer` que respeta la guarda del responsable con la sesión de la persona) o por Edge Functions con `service_role` (que omite RLS), que revalidan la autorización explícitamente antes de escribir.
- El enlace público de evidencia **no** usa sesión: se resuelve con `resolve_evidence_link(hash)` (`security definer`, solo `service_role`), que valida vigencia y revocación, registra el acceso y devuelve solo el código del viaje y su evidencia (sin datos personales del conductor ni ubicación). Ver `NOTIFICATIONS.md`.

## Criterios de aceptación clave (de Jira)

- Un usuario no accede a datos de otro cliente aunque manipule identificadores (AT de aislamiento).
- El cliente solo ve sus solicitudes y viajes.
- El conductor solo ve sus viajes asignados.
