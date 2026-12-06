## Context

Solicitudes, contactos, viajes y eventos están en `20261204213803_requests_and_trips.sql`, y la validación de transiciones y la inmutabilidad de eventos en `20261204213807_functions_and_triggers.sql`. MVP-24 agregó el vehículo asignado al conductor, el viaje activo único y el uso de vehículos. En `trip_events` solo puede insertar `service_role` (no hay política de inserción para clientes) y un trigger bloquea `UPDATE` y `DELETE`, pero nada escribe filas.

## Goals / Non-Goals

**Goals:** que la base conserve quién tuvo asignado cada viaje y registre sola cada transición, y que rechace solicitudes y contactos incoherentes.

**Non-Goals:** permisos y RLS, Edge Functions de asignación o de transición, y pantallas.

## Decisions

- Tabla `trip_assignments` (viaje, conductor, vehículo, `assigned_by`, `assigned_at`, `released_at`). Índice único parcial por `trip_id` donde `released_at is null`: una asignación abierta por viaje.
- La mantiene un trigger sobre `trips`. Abre una asignación cuando el viaje tiene conductor y vehículo y está en un estado con asignación. Cierra la abierta cuando cambia el conductor o el vehículo, cuando vuelve a `pendiente` y cuando llega a `entregado`, `no_entregado`, `cancelado` o `rechazado`. Un viaje `cerrado` ya cerró su asignación al entregarse.
- Un trigger de protección sigue el patrón de `driver_vehicle_assignments`: la base fija `assigned_at` y `assigned_by` (`auth.uid()`), la fila nace abierta, solo se puede cerrar y nunca se borra. La cuenta de quien asignó no se puede borrar mientras tenga historial.
- Un trigger posterior a cada cambio de estado inserta el evento: estado anterior (nulo al crear), estado nuevo, actor (`auth.uid()`, nulo si lo hace el rol de servicio) y origen `system`. Corre dentro de la misma transacción que el cambio, así que no puede faltar ni quedar a medias.
- Un trigger previo a la inserción en `trip_events` acepta un evento solo si su estado nuevo es el estado actual del viaje, su estado anterior es el estado nuevo del último evento (o nulo si no hay) y ambos estados difieren. El trigger automático siempre lo cumple; uno insertado a mano solo puede repetir una transición real, y un duplicado se rechaza.
- Los viajes existentes sin eventos reciben un evento inicial `null -> estado actual`, y los que tienen un último evento distinto de su estado reciben un evento que cierra la diferencia, antes de crear los triggers.
- Reglas de solicitudes con `check`: `reject_reason` no vacío cuando la solicitud está `rechazada`; nombre y teléfono de contacto con al menos un carácter visible. Una comprobación previa detiene la migración si hay filas que no cumplen, como en MVP-24.
- Un viaje con eventos o asignaciones no se puede borrar, porque ese historial no se borra. Los viajes terminan cancelados o cerrados, no eliminados.
- Las migraciones aplicadas no se modifican: todo va en una migración nueva.

## Riesgos / Trade-offs

- El actor del evento es nulo cuando la transición la hace el rol de servicio. Las Edge Functions de E6 deberán pasar el actor; queda como punto para esa épica, sin cambiar la tabla.
- El evento automático sustituye el registro manual que habrían hecho las Edge Functions. Si una función insertara además el suyo, la regla de coherencia rechaza el duplicado.
- Una asignación cerrada al entregar el viaje no cuenta como "activa" aunque el viaje siga cerrándose; el uso del vehículo ya queda en `vehicle_usage`.

## Migration Plan

Una migración nueva, aplicada primero en local y luego en `logitrack-mvp` con autorización. Antes de aplicar en el remoto se comprueba con consultas de solo lectura que las solicitudes y los contactos existentes cumplan las reglas; no hay viajes.
