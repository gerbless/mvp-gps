## Context

Las políticas están en `20261204213808_rls_policies.sql` y las de almacenamiento en `20261204213809_storage.sql`; las migraciones posteriores agregaron las de `driver_vehicle_assignments`, `trip_assignments` y `vehicle_usage`. Todas las políticas son `to public` y deciden con `app_role()`, `app_client_id()`, `app_is_trip_client()` y `app_is_trip_driver()`, que devuelven vacío para quien no tiene perfil activo. Un cliente sin RLS dejaría pasar todo a `service_role` y al dueño de las tablas, que omiten RLS por diseño: ahí la barrera son los triggers y las Edge Functions. Esta migración no cambia ese modelo.

## Goals / Non-Goals

**Goals:** fijar con pruebas el aislamiento por rol y cliente que ya existe, cerrar los cuatro huecos de la auditoría y entregar el resolvedor del enlace público.

**Non-Goals:** la Edge Function pública y las URL firmadas (E8), límites de uso del enlace, reescribir las políticas `to authenticated` y acotar los permisos de `authenticated` tabla por tabla.

## Decisions

- **Política de solicitudes:** se reemplaza `requests_cliente_insert` por la misma condición más `status = 'enviada'`, `reject_reason is null` y sitios de origen y destino que sean de su organización (la política lee `sites` como el cliente, así que un sitio ajeno no se ve y se rechaza). Es el único camino de un cliente para escribir esa tabla, así que no hace falta un trigger. Operaciones sigue creando en cualquier estado.
- **Política de incidencias:** `incidents_conductor_insert` pide además `created_by = auth.uid()`, igual que la de evidencia.
- **Permisos:** `revoke all on all tables in schema public from anon` y `alter default privileges in schema public revoke all on tables from anon`. Sin permiso de tabla, una consulta anónima falla con 42501 en lugar de devolver cero filas; la prueba acepta ambos resultados como "no accede". Las funciones auxiliares `app_*` siguen ejecutables por `anon`: sin perfil devuelven vacío y las policies nunca llegan a evaluarse.
- **`TRUNCATE`:** `revoke truncate on all tables in schema public from service_role` y el mismo ajuste en los permisos por defecto. `postgres` es dueño de todas las tablas y la prueba `api_permissions_test.sql` ya falla si otro rol lo es, así que los permisos por defecto de `postgres` alcanzan las tablas futuras.
- **Resolvedor:** `resolve_evidence_link(p_token_hash text)`, `security definer`, `set search_path = public, pg_temp`, devuelve `(trip_code, evidence_id, stage, kind, storage_path, created_at)`.
  - Busca el enlace por hash exacto y exige `revoked_at is null` y `expires_at > clock_timestamp()` (el reloj, no el inicio de la transacción); si no hay enlace válido devuelve cero filas sin registrar nada.
  - Con enlace válido inserta una fila en `link_accesses` y devuelve la evidencia de su viaje, ordenada por fecha. Un enlace válido de un viaje sin evidencia registra el acceso y devuelve cero filas.
  - No hace join con conductores, vehículos, cliente, firmante ni posiciones; `file_hash` y `created_by` tampoco salen.
  - `execute` solo para `service_role`: se revoca de `public`, `anon` y `authenticated`.
- **Prueba de aislamiento:** un script SQL con la matriz de la auditoría convertida en aserciones, un catálogo que exige RLS en toda tabla de `public` y la comprobación de permisos. Cada actor se simula con `set_config('request.jwt.claims', …)` y `set local role`, como en `own_profile_test.sql`.
- **Criterio para tablas nuevas:** se documenta como lista de decisiones, no como plantilla única. Cada tabla responde: qué dato guarda y cuán sensible es; quién lo lee (Operaciones, cliente, conductor, nadie salvo el servidor); quién lo escribe y por qué camino (política, Edge Function con `service_role` o trigger); si es inmutable; y cómo se enlaza con el cliente o el conductor para aislar. La prueba de catálogo exige RLS en toda tabla; el resto lo decide quien crea la tabla y lo justifica en el PR.
- Las migraciones aplicadas no se modifican: todo va en una migración nueva.

## Riesgos / Trade-offs

- Un cambio de permisos en producción no se puede probar con las filas existentes: se verifica el estado antes y después.
- `anon` deja de leer cualquier tabla; si un flujo futuro lo necesitara tendrá que pasar por una función o una Edge Function.
- El resolvedor registra un acceso por consulta, también si la Edge Function falla después de firmar. Es preferible un registro de más que un acceso sin registro.
- La regla de profundidad de triggers de MVP-27 sigue siendo una convención y no se toca aquí.

## Migration Plan

Una migración nueva, aplicada primero en local y luego en `logitrack-mvp` con autorización, tras leer los permisos actuales y confirmar que no hay otro dueño de tablas de `public`.
