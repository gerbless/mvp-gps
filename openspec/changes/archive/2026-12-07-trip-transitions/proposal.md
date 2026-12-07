## Why

La base ya valida el mapa de estados del viaje (`validate_trip_transition`) y deja un evento por cada cambio (`record_trip_event`), pero **nadie puede ejecutar una transición**: Operaciones solo tiene `UPDATE` directo (`trips_ops_all`) y el conductor ni siquiera tiene una política sobre `trips`. Además el servidor no controla **quién** hace cada transición (Operaciones podría saltarse los pasos del conductor con un `UPDATE` directo), no guarda el **motivo** de una cancelación y no comprueba que un viaje `no_entregado` tenga una incidencia, como exige `TRIP_LIFECYCLE.md`.

MVP-38 cierra ese hueco: una API de servidor para transitar, y la base como autoridad de quién puede qué.

## What Changes

- **Función `transition_trip(viaje, estado_destino, motivo)`** (SQL, `security definer` con `search_path` fijo): bloquea la fila, es idempotente (pedir el estado actual no falla ni duplica el evento) y devuelve errores claros. Rechaza el destino `asignado` y el rechazo `asignado → pendiente`, que pertenecen a la asignación (MVP-39).
- **Un único mapa de transiciones** (`trip_transition_rule(desde, hacia)`: quién la hace y si exige motivo). `validate_trip_transition` pasa a leerlo en vez de tener su propio `case`, sin cambiar qué transiciones permite.
- **Guarda de actor** (trigger sobre `trips`): para un usuario autenticado, solo el rol responsable hace cada transición; el conductor solo sobre sus viajes; el motivo es obligatorio donde corresponde; `no_entregado` exige una incidencia del viaje. Vale para la función y también para un `UPDATE` directo. El dueño de la base y el rol de servicio (sin usuario) quedan exentos, como en `guard_trip_creation`.
- **Motivo en el historial:** `trip_events.reason` (nullable), que `record_trip_event` rellena con el motivo de la transición.
- Documentación (`TRIP_LIFECYCLE.md` y comandos de prueba en `ENVIRONMENT.md`).
- Fuera de alcance: asignar conductor y vehículo y el rechazo del conductor (MVP-39), pantallas y app del conductor (MVP-40, E7), crear incidencias (MVP-41), sincronizar el estado de la solicitud y las notificaciones (E8).

## Capabilities

### New Capabilities
- `trip-transitions`: API de transición del viaje, matriz de quién puede cada transición, motivo obligatorio e incidencia para `no_entregado`.

### Modified Capabilities
- `trip-events`: el historial guarda el motivo de la transición.

## Impact

- Una migración nueva: `trip_transition_rule`, cambio de `validate_trip_transition`, `trip_events.reason`, `record_trip_event`, la guarda de actor y `transition_trip` con sus permisos (`authenticated`, no `anon`).
- Pruebas SQL, de concurrencia y de actualización nuevas; las existentes que actualicen `trips` como usuario autenticado podrían tener que ajustarse.
- Riesgo: ítem 2 (permisos y guardas). Pasa por evaluación nativa. La migración se aplica a `logitrack-mvp` solo con autorización explícita.
