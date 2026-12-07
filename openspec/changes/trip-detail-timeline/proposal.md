## Why

`/ops/trips` lista los viajes con su estado, pero no hay dónde ver un viaje por dentro: la cronología de sus hitos con la hora, ni la evidencia asociada. MVP-40 pide un detalle con ambas cosas. Los datos ya existen y Operaciones ya los lee por RLS (`trip_events`, `evidence` y el bucket privado `evidence`); falta leerlos y mostrarlos.

## What Changes

- **Enlace en el listado**: el código de cada viaje abre `/ops/trips/[id]`.
- **Página de detalle `/ops/trips/[id]`** (solo Operaciones): cabecera con código, estado, cliente, ruta, retiro, conductor y vehículo; **cronología** de los eventos del viaje en orden, con la hora de Santiago, el cambio de estado, quién lo hizo y el motivo si lo hay; **evidencia** agrupada por etapa, con tipo y hora.
- **Acceso a los archivos**: cada archivo de evidencia se abre con una URL firmada de corta duración (10 minutos), creada en el servidor con la sesión de Operaciones. El bucket sigue privado.
- Un viaje inexistente es 404; una lectura fallida se dice como tal y no como «sin datos».
- Pruebas de las lecturas y de las pantallas, una prueba SQL de aislamiento (un cliente o conductor ajeno no ve eventos ni archivos del viaje) y documentación en `TRIP_LIFECYCLE.md`.
- Sin migración: son lecturas bajo las políticas actuales.
- Fuera de alcance: subir evidencia (E7), incidencias y excepciones (MVP-41), cierre (MVP-42), vistas de cliente y conductor y el enlace público de evidencia (E8).

## Capabilities

### New Capabilities
- `trip-detail`: el detalle de un viaje para Operaciones, con su cronología de hitos y el acceso a su evidencia.

### Modified Capabilities
<!-- ninguna: el listado solo suma un enlace y las políticas no cambian -->

## Impact

- UI: `app/ops/trips/[id]`, `components/trip-list.tsx` (enlace) y componentes nuevos de detalle, con tests.
- Lecturas nuevas en `lib/trips` (detalle, eventos, evidencia, URL firmada).
- Una prueba SQL de aislamiento nueva; sin cambios de esquema.
- Riesgo: la URL firmada da acceso a un archivo privado a quien tenga el enlace hasta que expira (ítem 2: se crea solo en el servidor, tras comprobar el rol, con 10 minutos de vida). Pasa por evaluación nativa. No hay migración que aplicar al remoto.
