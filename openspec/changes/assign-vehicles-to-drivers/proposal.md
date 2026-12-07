## Why

Operaciones ya puede cargar conductores y vehículos (MVP-31), pero no puede unirlos: la base guarda qué vehículos tiene cada conductor, y nada en la aplicación lo escribe. Además el perfil del conductor sigue leyendo la columna `drivers.assigned_vehicle_id`, que la migración de uso de vehículos eliminó, así que hoy no puede mostrar su vehículo y la asignación de viajes no tiene de dónde tomar los datos.

## What Changes

- Nueva ficha **`/ops/drivers/[id]`**: muestra los vehículos que el conductor tiene ahora, permite asignarle un vehículo activo que aún no tiene y quitarle uno. Quitar cierra la asignación y deja el historial; nunca se borra. Desde la ficha se llega a la cuenta del usuario para editar sus datos.
- El listado `/ops/drivers` enlaza cada conductor a su ficha en vez de a la cuenta.
- Dos acciones de servidor, `assignVehicle` y `unassignVehicle`, que comprueban el rol, validan y traducen las respuestas de la base, entre ellas el rechazo de quitar un vehículo que un viaje sin terminar está usando.
- **Perfil del conductor**: lee sus asignaciones abiertas y muestra todos sus vehículos con patente y tipo, o «Sin vehículo asignado». Corrige la lectura rota.
- Sin migraciones ni cambios de esquema: la tabla de asignaciones, el trigger que firma y fecha los cambios y las políticas de acceso ya existen. Fuera de alcance: duplicados y reglas de datos (MVP-33) y que la asignación de viajes use estos datos (E6).

## Capabilities

### New Capabilities
- `driver-vehicle-assignment`: asignar y quitar vehículos de un conductor desde Operaciones, y que el conductor vea los suyos en su perfil.

### Modified Capabilities
- `driver-directory`: cada conductor del listado lleva a su ficha de asignación, y desde ahí a su cuenta.

## Impact

- Código nuevo en `app/ops/drivers/[id]/` y `lib/drivers/`; cambios en `components/role-profile.tsx` y en el enlace del listado de conductores.
- Pruebas de las acciones, de la ficha, del listado y del perfil (que hoy oculta el fallo porque simula la respuesta).
- Sin impacto en la base remota ni en contratos existentes.
