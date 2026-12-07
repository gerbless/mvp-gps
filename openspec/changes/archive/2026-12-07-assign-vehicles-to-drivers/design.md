## Context

`driver_vehicle_assignments` guarda cada vehículo que un conductor tiene o tuvo: una fila abierta tiene `unassigned_at` nulo, y el índice único parcial impide dos filas abiertas del mismo par. Un conductor puede tener varios vehículos a la vez. El trigger `guard_vehicle_assignment` fecha y firma cada alta, solo permite cerrar filas (nunca editar ni borrar) y rechaza con `LT304` cerrar una fila mientras un viaje sin terminar usa ese par. Las políticas dejan a Operaciones leer, insertar y actualizar, y al conductor leer las suyas. `vehicles_conductor_select` ya deja al conductor ver los vehículos que tiene vigentes.

## Decisions

- **La base es la autoridad.** Las acciones no repiten el trigger: validan formato (UUID), traducen códigos (`23505` asignación repetida, `LT304` viaje sin terminar, `23503` vehículo o conductor inexistente, `42501` sin permiso) y se apoyan en la respuesta vacía de una actualización para detectar una fila que ya no está abierta.
- **Asignar.** Inserta `(driver_id, vehicle_id)`; el trigger completa fechas y autor. La ficha ofrece solo vehículos activos que el conductor no tiene ya; un vehículo desactivado entre tanto lo rechaza la acción con un mensaje.
- **Quitar.** Actualiza la fila abierta poniendo `unassigned_at`, filtrando por `driver_id`, `vehicle_id` y `unassigned_at is null`, y pidiendo las filas afectadas; el trigger asigna el valor real y la firma. Si no cambia nada, el mensaje dice que la asignación ya no existía.
- **Ficha por conductor.** `lib/drivers/read.ts` suma `findDriver` (cuenta + vehículos vigentes con sus ids) y la lista de vehículos asignables. El conductor se identifica con `list_users` filtrando `role = conductor`, así un id de cliente u operador da 404.
- **Perfil.** `role-profile.tsx` lee `driver_vehicle_assignments` abiertas con `vehicles(plate, kind)` (la política deja al conductor ver solo las suyas) y muestra todas ordenadas por patente. Una lectura que falla es «servicio no disponible», no «sin vehículo». Las etiquetas de tipo salen de `lib/vehicles/kinds.ts` en lugar de la copia local.

## Risks

- Quitar un vehículo con viaje sin terminar debe explicarse, no mostrarse como error genérico.
- Dos operadores a la vez: asignar el mismo par choca con el índice único y se explica; quitar dos veces deja la segunda como «ya no existía».
- El perfil no debe mostrar vehículos ya cerrados: solo filas con `unassigned_at` nulo.
