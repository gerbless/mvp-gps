## Why

MVP-24 pide las migraciones de identidad y maestros. Las tablas ya existen y las 15 migraciones se aplican sobre una base limpia, con claves UUID y `created_at` en UTC. Una auditoría con sondeos revertidos muestra que la base todavía acepta datos que rompen las relaciones: una ficha de conductor para un perfil que no es conductor, nombres en blanco, la misma patente escrita de dos formas, coordenadas imposibles y el borrado de un cliente que elimina sus sitios sin aviso.

Además, el modelo actual guarda un solo vehículo por conductor y pisa el valor anterior. Los vehículos se comparten y se rotan, así que hace falta asignar varios a cada conductor y saber quién usó cada vehículo y cuándo.

## What Changes

Migraciones nuevas, sin modificar las ya aplicadas.

Integridad de maestros:
- Una ficha de conductor solo puede pertenecer a un perfil con rol `conductor`, y ese perfil no puede cambiar de rol mientras tenga ficha.
- Los nombres de cliente y de sitio no pueden quedar en blanco.
- La patente no puede quedar vacía y es única sin distinguir mayúsculas, espacios ni signos.
- Las coordenadas de un sitio van juntas y dentro de rango, o no van.
- Un cliente con sitios no se puede borrar.

Vehículos y conductores:
- **BREAKING** (solo en la base): `drivers.assigned_vehicle_id` se reemplaza por asignaciones con historial. Un conductor puede tener varios vehículos y un vehículo puede estar asignado a varios conductores.
- Cada viaje tiene un conductor y un solo vehículo. Si al crear o asignar el viaje el vehículo no está asignado a ese conductor, se le asigna automáticamente.
- Un conductor puede tener varios viajes programados, pero no puede aceptar uno sin haber finalizado el anterior. Un vehículo tampoco puede estar en dos viajes activos.
- Desde que el viaje se acepta, su conductor y su vehículo no se pueden cambiar.
- Solo un viaje entregado se puede cerrar: uno no entregado jamás cuenta como entregado.
- La base registra sola cada uso de un vehículo: viaje, solicitud, conductor, origen, destino, inicio, fin y resultado. El registro queda relacionado con esas tablas, guarda el origen y destino tal como eran al aceptar y nadie puede editarlo ni borrarlo.

Además, pruebas SQL y de concurrencia y actualización de la documentación.

Fuera de alcance: pantallas para asignar vehículos o consultar el historial (E4 y E6), revisión general de permisos y RLS (MVP-28), pruebas SQL en CI (MVP-72) y datos de demostración (MVP-62).

## Capabilities

### New Capabilities
- `master-data`: estructura e integridad de las tablas de identidad y maestros.
- `vehicle-usage`: asignación de vehículos a conductores, límite de viajes activos e historial de uso.

### Modified Capabilities
Ninguna.

## Impact

- Nuevas migraciones en `supabase/migrations/` y pruebas en `supabase/tests/`; `state_machine_test.sql` se ajusta si sus datos no cumplen las reglas.
- La política `vehicles_conductor_select` pasa a leer las asignaciones vigentes.
- `logitrack_docs/docs/DATA_MODEL.md`, `TRIP_LIFECYCLE.md`, `ENVIRONMENT.md`.
- Sin cambios en la aplicación ni en las Edge Functions: nada usa hoy la columna que se elimina.
- Adelanta reglas sobre viajes que tocan a MVP-25 y MVP-29.
- La aplicación en `logitrack-mvp` requiere autorización aparte y revisar antes que los datos existentes cumplan las reglas.
