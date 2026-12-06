## Why

MVP-28 pide RLS en todas las tablas de negocio, con políticas por rol y por cliente. El RLS ya existe y aísla bien: una auditoría con el catálogo y una sonda que se hace pasar por Operaciones, Cliente A, Cliente B, Conductor A y anónimo confirma que cada rol ve solo lo suyo y que cambiar identificadores no abre datos ajenos. La misma auditoría encuentra cuatro huecos:

- **Autoaprobación:** un cliente puede crear una solicitud ya `aprobada`. La matriz de roles reserva aprobar y rechazar a Operaciones.
- **Autoría falsa:** un conductor puede registrar una incidencia a nombre de otro conductor, porque `incidents` no valida `created_by` (la evidencia sí).
- **Enlace público sin resolvedor:** el tercer criterio del ticket (el enlace de evidencia se resuelve sin exponer otros datos) no tiene implementación. Solo existe el trigger de MVP-26.
- **Permisos de más:** `anon` conserva lectura y escritura sobre 17 tablas de `public` y solo RLS lo frena; `service_role` conserva `TRUNCATE`, que salta todas las reglas por fila (nota heredada de MVP-26 y MVP-27).

## What Changes

Una migración nueva, sin modificar las ya aplicadas.

- **Prueba de aislamiento** que fija como aserciones la matriz de lectura y escritura por rol y cliente, y comprueba por catálogo que toda tabla de `public` tiene RLS, para que una tabla futura no pueda olvidarlo.
- **Solicitudes:** un cliente solo crea solicitudes `enviada`, sin motivo de rechazo y con sitios de su propia organización.
- **Incidencias:** `created_by` debe ser el conductor que las crea.
- **Permisos:** `anon` pierde todos los permisos sobre las tablas de `public`, y `service_role` pierde `TRUNCATE`. Los permisos por defecto se ajustan para las tablas futuras.
- **Resolvedor del enlace público:** `resolve_evidence_link(hash)` valida que el enlace exista, esté vigente y no revocado, registra el acceso en `link_accesses` y devuelve solo el código del viaje y su evidencia (etapa, tipo, ruta y fecha). Lo ejecuta solo `service_role`.
- **Criterio para tablas nuevas:** una sección en `AUTH_AND_ROLES.md` y una línea en la Definition of Done de `CONVENTIONS.md` y en `AGENTS.md`: toda tabla nueva decide su RLS, sus permisos y sus políticas según qué dato guarda y quién lo usa, siguiendo las mismas reglas de este cambio.
- Documentación: `AUTH_AND_ROLES.md` (hoy nombra helpers que no existen), `NOTIFICATIONS.md` y `ENVIRONMENT.md`.

**BREAKING** (solo en la base): ni `anon` ni `service_role` pueden ya hacer lo que se les quita; ningún código actual lo usa.

Fuera de alcance: la Edge Function pública y las URL firmadas (E8), los límites de uso del enlace y acotar los permisos de `authenticated` tabla por tabla.

## Capabilities

### New Capabilities
- `rls-isolation`: qué ve y qué escribe cada rol, y permisos mínimos de los roles de la API.
- `evidence-link-resolution`: resolución del enlace público de evidencia sin exponer otros datos.

### Modified Capabilities
Ninguna.

## Impact

- Nueva migración en `supabase/migrations/`, pruebas en `supabase/tests/` y ajuste de las pruebas existentes que dependan de lo que se quita.
- `logitrack_docs/docs/AUTH_AND_ROLES.md`, `NOTIFICATIONS.md` y `ENVIRONMENT.md`.
- Sin cambios en la aplicación ni en las Edge Functions actuales: ninguna usa `anon` sobre estas tablas ni `TRUNCATE`.
- La Edge Function del enlace (E8) llamará a `resolve_evidence_link` con `service_role`.
- La aplicación en `logitrack-mvp` requiere autorización aparte; revocar permisos no depende de las filas existentes, pero se verifica el estado antes y después.

## Supuestos

- El resolvedor lo ejecuta solo `service_role` (la Edge Function), no `anon`, para que nadie lo llame directo sin límites.
- Un enlace inexistente, vencido o revocado devuelve lo mismo (vacío), para no revelar cuál fue.
- Un mismo enlace puede consultarse muchas veces y cada consulta queda registrada.
- El resolvedor no devuelve conductor, firmante, vehículo, ubicación ni cliente.
