## Why

MVP-41 pide registrar incidencias con motivo y que Operaciones autorice excepciones auditadas que el viaje refleje. Las tablas existen (`incidents`, `trip_exceptions`) y la excepción ya libera la salida o la entrega en la máquina de estados (MVP-38), pero la aplicación no puede crear ninguna de las dos, y las reglas son débiles:

- `incidents` acepta una descripción vacía, deja a Operaciones modificar o borrar incidencias por la API y deja que el cliente ponga `created_by` y `created_at`. No es un registro de auditoría.
- `trip_exceptions` solo se crea con `INSERT` directo (no hay función), admite repetir la misma regla en un viaje y nada impide autorizarla en un viaje ya cerrado.
- Ninguna de las dos deja huella en el historial del viaje: `trip_events` solo registra cambios de estado.

## What Changes

- **Función `register_incident(viaje, tipo, descripcion, clave)`** (SQL, `security definer`, `search_path` fijo): la ejecutan Operaciones y el conductor del viaje; exige tipo y descripción, rechaza viajes cerrados, cancelados o rechazados, y un reintento con la misma clave devuelve la incidencia ya registrada.
- **Función `authorize_exception(viaje, regla, motivo)`** (SQL, `security definer`): solo Operaciones; una sola excepción por viaje y regla, y un reintento devuelve la existente. El autor es siempre quien llama.
- **Incidencias de solo agregar**: la descripción no puede ir vacía, no se modifican ni se borran, y autor y hora los pone el servidor.
- **Una excepción por viaje y regla** (índice único); la migración se detiene con un mensaje claro si ya hubiera repetidas.
- **Solo por las funciones**: se cierran `INSERT`, `UPDATE` y `DELETE` directos de `authenticated` sobre ambas tablas; la lectura por RLS no cambia.
- **Pantalla `/ops/trips/[id]`**: secciones «Incidencias» y «Excepciones» con su formulario (registrar, autorizar), ambas también en la cronología mezcladas por hora con los cambios de estado, y la cabecera indica las excepciones vigentes. Cada lectura falla por separado.
- Documentación (`TRIP_LIFECYCLE.md`, `AUTH_AND_ROLES.md`, `ENVIRONMENT.md`).
- Fuera de alcance: la pantalla del conductor para registrar incidencias (E7; la función ya lo permite), notificaciones (E8) y el cierre del viaje (MVP-42).

## Capabilities

### New Capabilities
- `trip-incidents`: registrar incidencias del viaje con motivo, de forma auditable e idempotente.
- `trip-exceptions`: autorizar excepciones por regla, auditadas y reflejadas en el viaje.

### Modified Capabilities
<!-- ninguna: el detalle del viaje (trip-detail) suma secciones, pero sus requisitos no cambian -->

## Impact

- Una migración nueva: dos funciones, guardas, inmutabilidad de `incidents`, índices únicos y cierre de la escritura directa.
- UI: `app/ops/trips/[id]` (secciones, formularios, server actions) con tests; lecturas nuevas en `lib/trips`.
- Pruebas SQL, de concurrencia y de actualización nuevas; las existentes que insertan incidencias o excepciones directamente por la API tendrán que ajustarse.
- Riesgo: ítems 2 y 3 (permisos y un contrato de escritura que se cierra). Pasa por evaluación nativa. La migración se aplica a `logitrack-mvp` solo con autorización explícita y dry-run previo.
