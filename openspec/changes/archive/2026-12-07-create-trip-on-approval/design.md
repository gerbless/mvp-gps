## Context

`trips` ya tiene todo lo necesario: `request_id`, `client_id` (denormalizado para RLS), `status` con valor por defecto `pendiente`, `code` generado por el trigger `set_trip_code` y `creation_key` única e inmutable (RB-11). Un trigger obliga a que quien entra por la API cree el viaje `pendiente`. Operaciones puede insertar por la política `trips_ops_all`; el Cliente solo lee los suyos.

`decide_transport_request` (MVP-36) corre como `security invoker`, bloquea la fila de la solicitud y es idempotente para la misma decisión.

## Goals / Non-Goals

**Goals:**
- Aprobar y crear el viaje es una sola operación atómica.
- Repetir o competir por la aprobación nunca crea dos viajes.
- Operaciones ve los viajes pendientes; el detalle de la solicitud enlaza al viaje.

**Non-Goals:**
- Asignar, transicionar o cancelar viajes (MVP-38/39), detalle del viaje (MVP-40), viajes extra por solicitud, notificaciones.

## Decisions

- **El viaje se crea dentro de `decide_transport_request`**, no en una acción de servidor aparte. Así la aprobación y el viaje comparten transacción y la regla vive en la base. La función sigue siendo `security invoker`: el `insert` pasa por la política de Operaciones y por el trigger de nacimiento, sin saltarse ningún control.
- **`creation_key = id de la solicitud` (texto) e `insert ... on conflict (creation_key) where creation_key is not null do nothing`.** Una clave repetida significa «ya existe» (RB-11). Con el bloqueo de la fila, dos aprobaciones simultáneas se turnan; la segunda ve la solicitud ya aprobada y no inserta. La clave deja además el relleno repetible.
- **El camino «misma decisión» no vuelve a crear viajes.** Devuelve el estado sin cambios, como hoy. El relleno de la migración cubre las solicitudes aprobadas antes de este cambio.
- **Relleno de la migración con `insert ... select` sobre solicitudes `aprobada` sin viaje**, con la misma clave de creación. Corre como dueño de la base y el viaje nace `pendiente`.
- **El viaje no copia datos de la solicitud**: origen, destino, retiro y carga se leen por `request_id`. Una sola fuente de verdad.
- **Listado `/ops/trips`:** `listTrips` lee `trips` con la solicitud embebida (`transport_requests`, cliente y sitios), más reciente primero, con el mismo límite de 100 que las solicitudes. La lectura fallida es `null`, distinta de «sin viajes».
- **Estados del viaje:** `lib/trips/status.ts` con los 11 estados y sus etiquetas, igual que el de solicitudes; un estado desconocido se escribe tal cual llegó.
- **Detalle de solicitud:** se agrega `trips(id, code, status)` a las columnas del detalle. RLS decide qué viajes ve cada rol (el Cliente solo los de su cliente).

## Risks / Trade-offs

- **Orden de despliegue:** el detalle de solicitud y `/ops/trips` consultan `trips`, que ya existe, así que el código nuevo no falla sin la migración; simplemente no habría viajes. Aun así la migración se aplica antes de desplegar.
- **Concurrencia:** la garantía de «un viaje» descansa en el bloqueo de la fila y en el índice único de `creation_key`; las dos cosas se prueban con dos sesiones reales.
- **Solicitudes aprobadas sin viaje por `UPDATE` directo:** la política de Operaciones permite cambiar el estado sin pasar por la función. Ese cierre sigue como seguimiento de MVP-36.
