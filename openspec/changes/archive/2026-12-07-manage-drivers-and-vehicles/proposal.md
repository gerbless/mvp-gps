## Why

Operaciones no tiene pantallas para ver ni mantener los vehículos, y los conductores solo aparecen mezclados con el resto de las cuentas. Sin ellas no se pueden cargar las patentes ni revisar quién conduce, y la asignación de viajes (MVP-32 y E6) no tiene datos con los que trabajar.

## What Changes

- Nueva sección **Vehículos** (`/ops/vehicles`): listado con patente, tipo y estado; alta; edición de patente y tipo; activar y desactivar. No se borra: hay viajes y asignaciones que referencian al vehículo.
- Nueva sección **Conductores** (`/ops/drivers`): listado con nombre, teléfono, estado de la cuenta (Invitado, Activo, Desactivado) y vehículos vigentes en solo lectura. «Nuevo conductor» abre el alta de usuarios con el rol ya elegido, que ya envía la invitación de acceso; editar lleva a la ficha de la cuenta. No se duplican formularios.
- La navegación de Operaciones suma «Conductores» y «Vehículos».
- Sin migraciones ni cambios de esquema: las tablas, las restricciones de patente y las políticas ya existen. Fuera de alcance: asignar vehículos a conductores (MVP-32) y reglas de duplicados o de desactivación con viajes abiertos (MVP-33).

## Capabilities

### New Capabilities
- `vehicle-management`: listar, crear, editar y activar o desactivar vehículos desde Operaciones.
- `driver-directory`: ver los conductores con el estado de su cuenta y sus vehículos vigentes, y llegar al alta y a la edición existentes.

### Modified Capabilities

## Impact

- Código nuevo en `app/ops/vehicles/`, `app/ops/drivers/` y `lib/vehicles/`, `lib/drivers/`; cambios menores en `lib/auth/areas.ts` y en el alta de usuarios (rol preseleccionado desde la URL).
- Pruebas de las acciones y de las páginas; un caso de aislamiento por rol sobre vehículos.
- Sin impacto en la base remota ni en contratos existentes.
