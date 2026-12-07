## Context

`vehicles` ya existe con `plate` (única sin importar mayúsculas ni separadores; no puede quedar sin letras ni dígitos), `kind` (`camion`, `tracto`, `semirremolque`) y `active`, con acceso total solo para Operaciones. Los conductores son perfiles con rol `conductor` más una fila en `drivers`; el alta de usuarios ya la crea con teléfono obligatorio y envía la invitación. `list_users` ya entrega nombre, teléfono, rol y estado de la cuenta. Las asignaciones vigentes viven en `driver_vehicle_assignments`. La gestión de clientes (MVP-30) fija el patrón de pantallas y acciones.

## Decisions

- **Mismo patrón que clientes.** `lib/vehicles/read.ts` y `lib/vehicles/actions.ts` con acciones de servidor que comprueban el rol, validan y traducen los códigos de error de la base; páginas en `app/ops/vehicles/` con formularios que conservan lo escrito y un contador de intentos. La base sigue siendo la autoridad: la página solo guía.
- **Patente tal como se escribe.** Se guarda recortada y sin cambiar su forma; la base rechaza repetidas (`23505`) y vacías (`23514`) y la acción lo explica. No se impone un formato chileno de patente: el MVP también recibe patentes de tolerancia y semirremolques con otras formas, y las reglas de datos maestros son de MVP-33.
- **Desactivar, no borrar.** Un vehículo desactivado sigue en el listado, marcado, y se puede reactivar. La acción cambia solo `active`. Que un vehículo con viaje o asignación abierta no se pueda desactivar es de MVP-33.
- **Conductores sin formularios propios.** `/ops/drivers` lee con `list_users` filtrando `role = conductor` y suma los vehículos vigentes de `driver_vehicle_assignments` en una consulta aparte. «Nuevo conductor» lleva a `/ops/users/new?role=conductor`, y el alta de usuarios lee ese parámetro solo para preseleccionar el rol (valor inválido: se ignora). Editar lleva a `/ops/users/[id]`.
- **Navegación.** Dos enlaces nuevos en `lib/auth/areas.ts`.

## Risks

- Una lectura que falla no debe mostrarse como lista vacía: ambas pantallas muestran el aviso de servicio no disponible.
- El parámetro `role` de la URL no puede conceder nada: solo cambia el valor inicial de un selector que la base valida de todos modos.
- Un conductor sin vehículos vigentes es normal: se muestra «Sin vehículo», no un error.
