# Autenticación, roles y permisos — LogiTrack MVP

Cubre la épica **E2 (Autenticación, usuarios y roles)** y las políticas RLS de **E3**.

## Autenticación

- **Supabase Auth** con email + contraseña.
- **Sin autorregistro abierto**: los usuarios se crean por invitación desde Operaciones.
- Al dar de alta un usuario, Supabase Auth envía una invitación y la persona define su contraseña.
- Sesión con JWT; manejo de sesión/renovación en cliente y servidor (Next.js middleware + helpers de Supabase).
- Cierre de sesión limpia el token.

## Roles

Tres roles (enum `user_role`), cada uno con cuenta propia:

| Rol | Quién es | Alcance |
|---|---|---|
| `operaciones` | Equipo interno de la empresa de transporte | Ve y gestiona todo |
| `cliente` | Usuario de la empresa que solicita transporte (p. ej. Besalco) | Solo datos de su `client_id` |
| `conductor` | Conductor que ejecuta viajes | Solo sus viajes asignados |

El rol y el `client_id` viven en `profiles`. Una persona puede, en teoría, tener más de un rol en el producto completo; en el MVP se asume un rol por usuario.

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

- Middleware de Next.js redirige a login si no hay sesión.
- Cada grupo de rutas (`/ops`, `/cliente`, `/conductor`) valida el rol; un usuario fuera de su rol es redirigido.
- El frontend es una capa de UX, **no** la de seguridad: la autorización real la da RLS.

## Row Level Security (patrón)

Habilitar RLS en todas las tablas de negocio y definir políticas. El `role` y el `client_id` se obtienen del perfil del usuario autenticado (`auth.uid()`).

Helper recomendado (función `security definer`):

```sql
-- Devuelve el rol del usuario actual
create or replace function current_role() returns user_role
language sql stable security definer as $$
  select role from profiles where id = auth.uid()
$$;

-- Devuelve el client_id del usuario actual (null si no es cliente)
create or replace function current_client_id() returns uuid
language sql stable security definer as $$
  select client_id from profiles where id = auth.uid()
$$;
```

Ejemplos de políticas:

```sql
-- trips: operaciones ve todo; cliente ve lo suyo; conductor ve lo asignado
alter table trips enable row level security;

create policy trips_ops_all on trips
  for all using (current_role() = 'operaciones') with check (current_role() = 'operaciones');

create policy trips_cliente_select on trips
  for select using (current_role() = 'cliente' and client_id = current_client_id());

create policy trips_conductor_select on trips
  for select using (
    current_role() = 'conductor'
    and driver_id = auth.uid()
  );
```

```sql
-- transport_requests: cliente solo las suyas
create policy requests_cliente on transport_requests
  for select using (current_role() = 'cliente' and client_id = current_client_id());

create policy requests_cliente_insert on transport_requests
  for insert with check (current_role() = 'cliente' and client_id = current_client_id());
```

```sql
-- evidence: el conductor solo inserta en sus viajes; nadie actualiza/borra
create policy evidence_conductor_insert on evidence
  for insert with check (
    current_role() = 'conductor'
    and exists (select 1 from trips t where t.id = trip_id and t.driver_id = auth.uid())
  );
-- (sin políticas de update/delete => inmutable para usuarios)
```

Notas:
- Las escrituras que cambian estado del viaje pasan por **Edge Functions** con `service_role` (que omite RLS), pero la función revalida la autorización explícitamente antes de escribir.
- El enlace público de evidencia **no** usa sesión: se resuelve con una función `security definer` que recibe el hash del token, valida vigencia/revocación y devuelve solo la evidencia de ese viaje (sin datos personales del conductor ni ubicación). Ver `NOTIFICATIONS.md`.

## Criterios de aceptación clave (de Jira)

- Un usuario no accede a datos de otro cliente aunque manipule identificadores (AT de aislamiento).
- El cliente solo ve sus solicitudes y viajes.
- El conductor solo ve sus viajes asignados.
