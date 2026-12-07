## Context

`transition_trip` (MVP-38) deja `pendiente → asignado` y `asignado → pendiente` a la asignación (`LT602`). La base ya tiene `trips_assigned_pair` (conductor y vehículo desde `asignado`), `trips_sync_assignment` (historial en `trip_assignments`), `trips_fixed_pair` (el par queda fijo desde `aceptado`) y los índices de un solo viaje activo por conductor y por vehículo. Falta quien asigne y la comprobación de recursos activos.

## Decisions

- **Función SQL, no Edge Function**, igual que MVP-38: la regla no tiene efectos fuera de la base. `security definer` para fijar el par sin dar al conductor un `UPDATE` sobre `trips`.
- **La guarda es la autoridad, la función ordena.** Un trigger `trips_resources_guard` (`before insert or update of driver_id, vehicle_id, status`) valida los recursos cuando el par cambia o el viaje entra en `asignado`. La función solo bloquea la fila, valida el estado y delega en el `UPDATE`.
- **Quién asigna**: solo Operaciones (`app_role()`); lo comprueba la función (`42501`). La guarda de actor de MVP-38 ya exige Operaciones para `pendiente → asignado`, así que un `UPDATE` directo queda igual de acotado.
- **Estados asignables**: `pendiente` (pasa a `asignado`) y `asignado` (reasigna el par, sigue `asignado`). Desde `aceptado` el par queda fijo (`LT305`, existente).
- **Errores**: `42501` sin permiso o sin sesión, `LT701` viaje inexistente, `LT702` estado no asignable, `LT703` conductor no válido (no existe, inactivo o sin rol `conductor`), `LT704` vehículo no válido (no existe o inactivo).
- **Idempotencia**: asignar el mismo par a un viaje ya `asignado` con ese par devuelve el estado sin escribir; no hay evento ni cambio en `trip_assignments`.
- **Disponibles** es un filtro de la pantalla, no una regla de la base: un conductor con un viaje activo puede tener otros programados (decisión de MVP-24); al aceptar rige la unicidad existente.
- **Guarda sobre cualquier rol**, incluido el dueño: es integridad de datos, no permisos. Solo actúa cuando el par cambia o el viaje entra en `asignado`, así que filas existentes y fixtures que no cambian el par no se ven afectados.
- **UI**: la server action de `/ops/trips` llama a la función con la sesión de Operaciones y traduce `LT703`/`LT704`/`LT702` a mensajes claros; la lista de opciones sale de las tablas con RLS de Operaciones.

## Risks / Trade-offs

- Un vehículo o conductor desactivado después de asignarse sigue en su viaje hasta que cambie el par: desactivar no reasigna (fuera de alcance).
- Dos asignaciones a la vez del mismo viaje: el bloqueo de fila las ordena; la segunda ve `asignado` y, si el par difiere, reasigna; si es igual, es un reintento.
