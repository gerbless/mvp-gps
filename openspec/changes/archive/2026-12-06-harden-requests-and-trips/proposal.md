## Why

MVP-25 pide las migraciones de solicitudes y viajes: solicitudes, contactos, viajes, asignaciones y eventos del viaje (solo inserción). Las tablas de solicitudes, contactos, viajes y eventos ya existen, y la máquina de estados ya se valida en la base. Una auditoría contra los criterios del ticket encuentra tres faltantes:

- **No existe la tabla de asignaciones.** El conductor y el vehículo son columnas del viaje, así que reasignar un viaje antes de aceptarlo no deja rastro de quién lo tuvo asignado.
- **Nadie escribe los eventos.** Ningún trigger registra una transición, y el rol de servicio puede insertar un evento que no coincide con el estado real del viaje.
- **Las solicitudes aceptan datos vacíos.** Una solicitud rechazada puede quedar sin motivo y los contactos aceptan nombre y teléfono en blanco.

## What Changes

Una migración nueva, sin modificar las ya aplicadas.

Asignaciones del viaje:
- Nueva tabla de asignaciones: por cada asignación guarda viaje, conductor, vehículo, quién la hizo, desde cuándo y hasta cuándo.
- Un viaje tiene como máximo una asignación abierta. La base la abre al asignar, la cierra al cambiar conductor o vehículo, al volver a pendiente y al terminar o cancelar el viaje.
- Nadie escribe ni borra asignaciones directamente: solo la base, y las cerradas no se modifican.

Eventos del viaje:
- **BREAKING** (solo en la base): la base registra sola un evento en cada cambio de estado, con estado anterior, estado nuevo y actor. Un evento insertado a mano solo es válido si registra el estado actual del viaje a partir del último evento.
- Los viajes que ya existen reciben un evento inicial con su estado actual.

Reglas de solicitudes:
- Una solicitud rechazada exige un motivo.
- El nombre y el teléfono de un contacto no pueden quedar en blanco.

Además, pruebas SQL y actualización de la documentación.

Fuera de alcance: permisos y RLS (MVP-28), Edge Functions y pantallas (E5 y E6), pruebas SQL en CI (MVP-72) y datos de demostración (MVP-62).

## Capabilities

### New Capabilities
- `trip-assignments`: historial de asignaciones de un viaje, con una sola abierta.
- `trip-events`: registro automático y coherente de cada cambio de estado del viaje.
- `request-rules`: reglas de datos de solicitudes y contactos.

### Modified Capabilities
Ninguna.

## Impact

- Nueva migración en `supabase/migrations/`, pruebas en `supabase/tests/` y ajuste de `state_machine_test.sql` si sus datos no cumplen las reglas.
- `logitrack_docs/docs/DATA_MODEL.md` y `TRIP_LIFECYCLE.md`.
- Sin cambios en la aplicación ni en las Edge Functions: hoy nada escribe asignaciones ni eventos.
- Complementa las reglas de viaje y vehículo de MVP-24: no las repite.
- La aplicación en `logitrack-mvp` requiere autorización aparte. Allí no hay viajes; las solicitudes y los contactos se revisan antes de aplicar.
