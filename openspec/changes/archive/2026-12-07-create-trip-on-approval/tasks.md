## 1. Base de datos

- [x] 1.1 Prueba SQL primero (`supabase/tests/create_trip_test.sql`): aprobar crea un viaje pendiente ligado con el cliente y un código `V-nnnn`; rechazar no crea; aprobar dos veces deja uno; todo o nada si el viaje falla; una clave de creación ya usada no duplica; el Cliente ve su viaje y no el de otro; observar el RED
- [x] 1.2 Migración `20261207020000`: reemplaza `decide_transport_request` para crear el viaje con `creation_key` = id de la solicitud y `on conflict do nothing`, y rellena las aprobadas sin viaje; la prueba pasa
- [x] 1.3 Prueba de concurrencia (`create_trip_concurrency_test.sh`): dos aprobaciones a la vez dejan un solo viaje; aprobar y rechazar a la vez dejan cero o uno
- [x] 1.4 Prueba de actualización (`create_trip_upgrade_test.sh`, versión anterior `20261207010000`): una solicitud aprobada sin viaje recibe el suyo, y las demás filas no cambian

## 2. Lectura

- [x] 2.1 `lib/trips/status.ts`: los 11 estados y sus etiquetas, con estado desconocido tal cual; pruebas primero
- [x] 2.2 `lib/trips/read.ts` (`listTrips`, límite 100, más reciente primero, `null` si falla) y pruebas de columnas y errores
- [x] 2.3 `lib/requests/read.ts`: `trips(id, code, status)` en el detalle; prueba de columnas

## 3. Pantallas

- [x] 3.1 `components/trip-list.tsx` y `app/ops/trips/page.tsx` (guardia de Operaciones, vacío, servicio caído) y el enlace «Viajes» en el menú
- [x] 3.2 Detalle de solicitud: línea «Viaje» con código y estado, para Operaciones y Cliente, omitida sin viaje
- [x] 3.3 Pruebas de páginas por rol: acceso a `/ops/trips`, orden, vacío, estado desconocido, lectura caída, línea «Viaje»

## 4. Cierre

- [x] 4.1 `lint`, `format:check`, `typecheck`, `test` y `build` en verde; `supabase db reset` y `run-all.sh` completos; mutación sobre la función SQL y el código nuevo
- [x] 4.2 Evaluación de riesgo nativa (migración, ítem 4) y revisión si corresponde
