## Context

`validate_trip_transition` (trigger `BEFORE UPDATE` de `trips`) permite el mapa de estados y exige la evidencia de salida y de entrega salvo excepción. `record_trip_event` (trigger `AFTER INSERT OR UPDATE`) inserta el evento con estado anterior, nuevo, `auth.uid()` y origen `system`. RLS de `trips`: `trips_ops_all` (Operaciones todo), `trips_cliente_select` y `trips_conductor_select` (solo lectura); el conductor no puede escribir. `app_role()` y `auth.uid()` leen el JWT de la sesión.

Las pruebas actuales actúan como dueño de la base (`postgres`/`supabase_admin`, sin `auth.uid()`) y llevan viajes a cualquier estado, incluido `no_entregado` sin incidencias.

## Goals / Non-Goals

**Goals:**
- Una API de transición con el servidor como autoridad: mapa, rol responsable, motivo e incidencia.
- Que nada se pueda saltar con un `UPDATE` directo de un usuario autenticado.
- Un solo lugar donde vive el mapa de transiciones.

**Non-Goals:** asignación y rechazo del conductor, pantallas, incidencias, estado de la solicitud, notificaciones.

## Decisions

- **Función SQL, no Edge Function.** Es atómica con el bloqueo de fila y el historial, el actor sale de `auth.uid()` sin la clave `service_role`, y se prueba con el arnés SQL y de concurrencia existente. Mismo criterio que `decide_transport_request`.
- **`transition_trip` es `security definer`**, porque el conductor no tiene (ni debe tener) `UPDATE` sobre `trips`: con una política de `UPDATE` podría cambiar `vehicle_id` en su viaje. Compensa con `search_path = public, pg_temp`, `revoke ... from public, anon`, `grant ... to authenticated` y una comprobación de `auth.uid()` al inicio. No duplica la matriz de roles: bloquea, es idempotente, pasa el motivo y deja que el trigger autorice.
- **El trigger es la autoridad, no la función.** La guarda de actor corre en `BEFORE UPDATE OF status` y aplica cuando `auth.uid()` no es nulo. Así un `UPDATE` directo de Operaciones por la API también queda sujeto a la matriz. El dueño y el rol de servicio no tienen `auth.uid()` y quedan exentos; las pruebas y datos existentes siguen funcionando.
- **`trip_transition_rule(desde, hacia)`** devuelve el rol responsable y si exige motivo, y no devuelve fila para una transición inexistente. `validate_trip_transition` la usa en lugar de su `case`; si no hay fila, sigue levantando su error de siempre. La guarda de actor, si no hay fila, no hace nada y deja que `validate_trip_transition` rechace. Se prueba que el conjunto de transiciones permitidas no cambia.
- **Matriz** (de `TRIP_LIFECYCLE.md`): Operaciones: `pendiente → asignado`, `→ cancelado` (con motivo, desde `pendiente` y `asignado`), `en_transito`/`en_destino → no_entregado` (con incidencia), `entregado → cerrado`. Conductor, solo sobre su viaje: `asignado → aceptado`, `asignado → pendiente` (con motivo), `aceptado → en_origen`, `en_origen → en_transito`, `en_transito → en_destino`, `en_destino → entregado`. Cliente: ninguna.
- **El motivo viaja en una variable de transacción** (`app.trip_reason`, `set_config(..., true)`): `transition_trip` la fija antes del `UPDATE` y la limpia después. La guarda la lee para exigirla (nula o en blanco = error) y `record_trip_event` la guarda en `trip_events.reason`, recortada. Un `UPDATE` directo sin motivo no puede cancelar. Un cliente no puede fijar variables de sesión arbitrarias por PostgREST.
- **Códigos de error:** `42501` (rol no autorizado, conductor ajeno, sin sesión), `LT601` (el viaje no existe), `LT602` (el destino pertenece a la asignación: usa MVP-39), `LT603` (falta el motivo), `LT604` (`no_entregado` sin incidencia). La transición inexistente conserva el error actual.
- **Idempotencia:** pedir el estado que el viaje ya tiene devuelve ese estado sin `UPDATE`, sin evento y sin exigir rol ni motivo. Con dos transiciones simultáneas, el bloqueo de fila las serializa: la segunda ve el estado nuevo y falla por transición no permitida o es un no-op si pedía el mismo destino.
- **Incidencia:** `exists (select 1 from incidents where trip_id = ...)` solo para usuarios autenticados, como el resto de la guarda; `trip_history_test` y `vehicle_usage_test` mandan viajes a `no_entregado` como dueño y siguen igual. Crear incidencias es MVP-41.

## Risks / Trade-offs

- **`security definer`:** un error en la comprobación inicial abriría la función a quien no debe. Mitigación: la autorización real está en el trigger sobre `trips`, que la función no puede saltarse (corre con el `auth.uid()` de la sesión), y hay pruebas por rol, anónimo y conductor ajeno.
- **La guarda puede romper pruebas existentes** que actualizan `trips` como usuario autenticado: se localizan con la regresión completa y se ajustan.
- **Variable de sesión como canal del motivo:** es contenido, no autoridad. Si faltara, la guarda rechaza; nunca concede.
- **La migración corre sobre producción** (sin viajes de producción aún, salvo los que cree el flujo de MVP-37). No toca datos: añade una columna nullable, funciones y un trigger.
