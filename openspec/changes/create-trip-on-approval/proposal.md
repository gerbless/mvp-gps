## Why

Operaciones ya puede aprobar una solicitud (MVP-36), pero aprobarla no produce nada: la tabla `trips` existe y nadie crea viajes. Sin el viaje no hay nada que asignar (MVP-39) ni que ejecutar. Además no existe ningún listado de viajes en la aplicación, así que aunque el viaje existiera, Operaciones no podría verlo.

Crear el viaje es parte de la decisión, así que vive en la base (principio «servidor como autoridad») y en la misma transacción: una solicitud aprobada nunca puede quedar sin viaje, ni un viaje existir sin que la solicitud esté aprobada.

## What Changes

- **`decide_transport_request` crea el viaje al aprobar.** En la misma transacción de la aprobación crea un viaje `pendiente`, ligado a la solicitud (`request_id`), con el `client_id` de la solicitud y su `code` autogenerado (`V-0001`…). Si algo falla, no se aprueba nada.
- **Un viaje por aprobación.** La clave de creación del viaje (`creation_key`) es el id de la solicitud, así que repetir la aprobación (reintento o doble clic) no duplica el viaje. Rechazar no crea viajes. No se agregan viajes ni carga a una solicitud ya aprobada.
- **Migración aditiva con relleno.** Reemplaza la función y crea el viaje de las solicitudes que ya estuvieran `aprobada` sin viaje (hoy en producción hay 0 decididas; queda correcto igual).
- **Listado de viajes para Operaciones** en `/ops/trips`, solo lectura: código, cliente, retiro, origen y destino, estado y enlace a la solicitud; el más reciente primero. Enlace «Viajes» en el menú. MVP-40 lo amplía con detalle y línea de tiempo.
- **El detalle de la solicitud muestra su viaje** («Viaje V-0001 · Pendiente») para Operaciones y para el Cliente.
- Fuera de alcance: asignar conductor y vehículo (MVP-39), máquina de estados (MVP-38), detalle del viaje y línea de tiempo (MVP-40), notificaciones (E8) y agregar viajes extra a una solicitud.

## Capabilities

### New Capabilities
- `trip-creation`: aprobar una solicitud crea su viaje `pendiente`, una sola vez, y el viaje queda ligado a ella.
- `trip-list`: listado de solo lectura de los viajes para Operaciones.

### Modified Capabilities
- `request-list`: el detalle de la solicitud muestra el viaje que originó.
- `request-decision`: aprobar además crea el viaje, en la misma transacción.

## Impact

- Migración nueva (reemplaza una función y rellena viajes); pruebas SQL, de concurrencia (dos aprobaciones a la vez producen un solo viaje) y de actualización sobre datos anteriores.
- Código en `lib/trips/` (estados y lectura), `lib/requests/read.ts` (viaje en el detalle), una pantalla `/ops/trips`, el menú y el detalle de solicitudes.
- Riesgo: ítem 4 (concurrencia: dos aprobaciones a la vez). La migración es aditiva; aplicarla al remoto requiere autorización explícita y debe hacerse antes de desplegar el código nuevo.
