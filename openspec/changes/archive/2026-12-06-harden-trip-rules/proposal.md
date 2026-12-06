## Why

MVP-29 pide que la base aplique las reglas críticas del viaje: no saltar estados, no marcar salida sin evidencia mínima y que los reintentos no dupliquen viajes, eventos ni notificaciones. Una auditoría con el código y una sonda con rollback muestra que la mayor parte ya existe y está bien resuelta: el trigger `validate_trip_transition` rechaza los saltos al actualizar, repetir una transición no duplica el evento (lo escribe un trigger), `evidence.storage_path` y `notifications.dedupe_key` son únicos y hay un índice de una asignación abierta por viaje.

La misma auditoría encuentra cuatro huecos:

- **Viaje insertado en un estado avanzado:** el trigger solo protege `UPDATE`. Un viaje se puede insertar directamente en `en_transito`, sin evidencia, y Operaciones puede hacerlo con su sesión (`trips_ops_all`).
- **Evidencia mínima de una sola foto:** basta una foto de etapa `salida` para pasar a `en_transito`; la documentación exige cuatro fotos, guía de despacho y video 360°.
- **Excepciones débiles:** aceptan un motivo en blanco y un autor que no es de Operaciones, se pueden borrar después, y una excepción de entrega también libera la evidencia de salida (cualquier fila sirve para ambas reglas).
- **Reintentos que duplican viajes:** no hay nada que identifique un intento de creación; un segundo y un tercer viaje de la misma solicitud se aceptan.

## What Changes

Una migración nueva, sin modificar las ya aplicadas.

- **Viajes:** para los roles de la API (`authenticated`, `anon`, `service_role`) un viaje nace `pendiente`; `postgres` y el SQL directo quedan libres, para migraciones y datos de prueba.
- **Evidencia de salida:** pasar a `en_transito` exige al menos 4 fotos, 1 documento y 1 video de la etapa `salida`, salvo una excepción de `salida`.
- **Excepciones:** el motivo debe tener texto, el autor debe ser un perfil activo de Operaciones (y, con una sesión, la propia persona), la fecha la fija el servidor, no se pueden modificar ni borrar, y cada una declara qué regla libera: `salida` o `entrega`. **BREAKING** (solo en la base): `trip_has_exception(uuid)` pasa a `trip_has_exception(uuid, text)`; ninguna Edge Function ni código de la aplicación la usa.
- **Idempotencia de viajes:** columna `trips.creation_key`, opcional y única, que quien crea el viaje (la Edge Function de E6) envía en cada intento; un conflicto significa «ya creado». No cambia después de creada.
- Pruebas de las reglas y de la actualización, y documentación en `TRIP_LIFECYCLE.md`, `EVIDENCE_AND_STORAGE.md`, `DATA_MODEL.md` y `ENVIRONMENT.md`.

Fuera de alcance, para E5 y E6: exigir una incidencia para `no_entregado`, el motivo al cancelar o rechazar (no hay columna), una máquina de estados de solicitudes y distinguir qué lado muestra cada foto (requiere una columna de evidencia que define E7 con la captura).

## Capabilities

### New Capabilities
- `trip-integrity`: cómo nace un viaje y cómo se evita duplicarlo.
- `departure-evidence`: la evidencia mínima para salir.
- `trip-exceptions`: autorización, auditoría y alcance de las excepciones.

### Modified Capabilities
Ninguna.

## Impact

- Nueva migración con precheck, pruebas en `supabase/tests/` y ajuste de `api_permissions_test.sql` y `vehicle_usage_test.sql`, que usan excepciones.
- Documentación de los cuatro archivos nombrados arriba.
- Sin cambios en la aplicación ni en las Edge Functions actuales.
- La Edge Function de creación de viajes (E6) enviará `creation_key` y tratará su conflicto como «ya creado».
- La aplicación en `logitrack-mvp` requiere autorización aparte; antes se cuentan las excepciones existentes, porque la migración se detiene si hay alguna sin declarar su regla.

## Supuestos

- El mínimo de salida (4 fotos, 1 documento, 1 video) es el valor por defecto; vive en una sola función para cambiarlo en un solo lugar.
- Las filas de `trip_exceptions` que existan antes de la migración deben decidirse a mano; se espera que no haya ninguna.
- Quien crea viajes en producción son Operaciones con su sesión o el servidor; el SQL directo es el dueño de la base.
