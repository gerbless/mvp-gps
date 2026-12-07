## Context

`incidents` (tipo, descripción nullable, autor, fecha) y `trip_exceptions` (regla `salida`/`entrega`, motivo, autor de Operaciones, fecha, inmutable, con guarda `guard_trip_exception`) existen. `transition_trip` y la guarda de transiciones leen `trip_exception_on_file` y exigen una incidencia para `no_entregado` (`LT604`). Hoy las escribe quien tenga RLS por `INSERT` directo: Operaciones en ambas, el conductor en incidencias.

## Decisions

- **Dos funciones, como MVP-38 y MVP-39**: `register_incident` y `authorize_exception`, `security definer`, `search_path` fijo, solo `authenticated` (no `anon`), `42501` sin sesión o sin el rol. Bloquean el viaje (`for update`), así que dos llamadas a la vez se serializan.
- **Errores propios** `LT801` viaje inexistente (también para un conductor que no es el del viaje: no se filtra su existencia), `LT802` viaje cerrado, cancelado o rechazado, `LT803` incidencia sin tipo o descripción, `LT804` regla de excepción desconocida. El motivo vacío de una excepción sigue siendo `LT316` de la guarda existente.
- **Idempotencia**: `incidents.client_key uuid` con índice único `(trip_id, client_key)` donde no sea nulo; un reintento con la misma clave devuelve el `id` ya registrado. La pantalla genera la clave en el servidor al pintar el formulario y se renueva al recargar tras registrar. Una excepción se repite por `(trip_id, rule)`: la segunda llamada devuelve la existente sin cambiar el motivo.
- **Incidencias de solo agregar**: trigger `incidents_immutable` (`prevent_mutation`) y guarda de `INSERT` que exige descripción no vacía, fija `created_at := clock_timestamp()` y, con sesión, `created_by := auth.uid()`. La restricción de descripción va `not valid` para no fallar por filas viejas; rige para las nuevas.
- **Excepciones únicas por viaje y regla**: índice único `(trip_id, rule)`. La migración se detiene con `LT` claro y un mensaje que dice qué hacer si ya hay repetidas, igual que la de MVP-36; no se borra nada.
- **Cerrar la escritura directa**: `revoke insert, update, delete` a `authenticated` y `anon` sobre ambas tablas, y las políticas pasan a solo lectura (`incidents_ops_select`, `incidents_conductor_select`, `trip_exceptions_ops_select`). Las funciones corren como dueño y la guarda sigue protegiendo al servidor (`service_role`) y al dueño de la base.
- **Viajes cerrados no reciben ni incidencias ni excepciones**; en cualquier otro estado sí. Un tipo de incidencia es texto libre no vacío en la base (para no atar a E7); la pantalla ofrece una lista conocida (daño, responsable ausente, documento faltante, retraso, otro).
- **La cronología mezcla tres fuentes** (eventos, incidencias, excepciones) por hora, en una función pura con test. Cada lectura falla por separado y lo dice, como en MVP-40.
- **Server actions** `registerIncident` y `authorizeException` con el mismo patrón de estado que `assignTrip`: validan, llaman a la función, traducen los códigos a mensajes y revalidan la página.

## Risks / Trade-offs

- Cerrar la escritura directa cambia un contrato (ítem 3). Ninguna parte de la aplicación escribe hoy estas tablas; E7 usará la función. Los tests SQL existentes que insertan directo se ajustan.
- Una excepción repetida con otro motivo no lo cambia: el primero queda como el auditado, a propósito, porque lo inmutable es lo que se firmó.
- Sin función de anulación: una incidencia o excepción mal puesta se corrige agregando otra, igual que la evidencia.
