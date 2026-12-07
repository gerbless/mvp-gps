## Why

Un viaje `pendiente` pasa a `asignado` hoy con un `UPDATE` directo de Operaciones sobre `trips` (`trips_ops_all`). No hay una API de asignación, la pantalla `/ops/trips` solo lista, y **nada comprueba que el conductor o el vehículo estén activos** (ni que el perfil sea de rol `conductor`): se puede asignar un recurso inactivo, justo lo que MVP-39 prohíbe. Además, `transition_trip` (MVP-38) rechaza el destino `asignado` y lo deja a la asignación.

## What Changes

- **Función `assign_trip(viaje, conductor, vehiculo)`** (SQL, `security definer`, `search_path` fijo, solo Operaciones): bloquea el viaje, exige que esté `pendiente` o `asignado`, valida los recursos y fija conductor, vehículo y estado `asignado` en un solo `UPDATE`. Un reintento con el mismo par devuelve el estado sin duplicar nada. Mientras el viaje sigue `asignado`, permite cambiar el par.
- **Guarda de recursos** (trigger sobre `trips`): al fijar o cambiar conductor o vehículo, el conductor debe ser un perfil activo de rol `conductor` y el vehículo debe estar activo. Rige para la función y para un `UPDATE` directo; los viajes existentes no se tocan hasta que cambie su par.
- **Disponibles** (lo que ofrece la pantalla): activos y sin otro viaje activo (`aceptado` a `en_destino`). La unicidad de viaje activo por conductor y por vehículo ya existente sigue siendo el respaldo al aceptar.
- **UI en `/ops/trips`**: formulario para asignar un viaje `pendiente` (conductor y vehículo disponibles), con una server action que llama a la función.
- Documentación (`TRIP_LIFECYCLE.md`, comandos de prueba en `ENVIRONMENT.md`).
- Fuera de alcance: el rechazo del conductor (`asignado → pendiente`, hoy `LT602`) y la pantalla del conductor (E7); notificaciones de asignación (E8).

## Capabilities

### New Capabilities
- `trip-assignment`: asignar conductor y vehículo a un viaje desde Operaciones, con recursos activos y sin duplicar la asignación.

### Modified Capabilities
<!-- ninguna: la inmutabilidad del historial y el mapa de transiciones no cambian -->

## Impact

- Una migración nueva: `assign_trip`, guarda de recursos y sus permisos (`authenticated`, no `anon`).
- UI: `app/ops/trips` (formulario y server action, con tests).
- Pruebas SQL, de concurrencia y de actualización nuevas; las existentes que asignen un recurso inactivo podrían tener que ajustarse.
- Riesgo: ítem 2 (permisos y guardas). Pasa por evaluación nativa. La migración se aplica a `logitrack-mvp` solo con autorización explícita.
