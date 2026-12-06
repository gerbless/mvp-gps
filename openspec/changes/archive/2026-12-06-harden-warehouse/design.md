## Context

Las tablas están en `20261204213805_warehouse.sql`; la inmutabilidad de `warehouse_entry_events` y la función `prevent_mutation`, en `20261204213807_functions_and_triggers.sql`; y las políticas, en `20261204213808_rls_policies.sql` (Operaciones gestiona ingresos y despachos, el cliente lee sus ingresos). Los permisos y las políticas se revisan en MVP-28. Los códigos de error siguen la serie: LT314 para la comprobación de datos existentes y LT315 para las reglas de bodega.

## Goals / Non-Goals

**Goals:** que la base rechace ingresos y despachos incoherentes, que el estado de un ingreso lo determine la base y que su historial lo escriba la base.

**Non-Goals:** permisos y RLS, la función programada de alertas, entregas parciales, identificar al tercero más allá de nombre y RUT, y pantallas.

## Decisions

- Restricciones de `warehouse_entries`: `(source = 'viaje') = (trip_id is not null)`, dueño con texto, RUT nulo o con texto, `threshold_days > 0`, y un índice único parcial sobre `trip_id` donde `source = 'viaje'`, así un viaje ingresa una sola vez y la repetición de una función no duplica el ingreso.
- Un trigger previo en `warehouse_entries` fija `entered_at` y `created_at` con la hora del servidor, exige que nazca `en_stock`, rechaza el borrado y, para `source = 'viaje'`, exige que el viaje esté en `entregado` o `cerrado`. En `UPDATE` rechaza cambiar `id`, `source`, `trip_id`, `entered_at` y `created_at`. Dueño, RUT, cliente, descripción y umbral siguen editables, porque son datos que Operaciones corrige.
- El estado solo cambia desde `en_stock`: a `resuelto` a mano, y a `despachado` solo desde el trigger del despacho (profundidad de trigger 2 o más, igual que en MVP-25 y MVP-26). `despachado` y `resuelto` son finales.
- `warehouse_dispatches`: un índice único sobre `entry_id` (una carga se despacha una vez, también dentro de una misma sentencia). Un trigger previo toma el ingreso con `for update`, exige que esté `en_stock`, exige que el viaje de salida no sea el viaje de origen y fija `created_at`. El mismo trigger rechaza un viaje de salida `cancelado` o `rechazado`, que ya no puede llevar la carga; esa regla vale al despachar y no entra en la comprobación previa, porque un viaje puede cancelarse después y eso es historia, no un dato inválido. Tomar la fila serializa un despacho contra otro y contra una resolución simultánea. Un trigger posterior pasa el ingreso a `despachado`. Los despachos usan `prevent_mutation`.
- Un trigger posterior en `warehouse_entries` inserta los eventos `ingreso` (al crear), `despachado` y `resuelto` (al cambiar el estado). Un trigger previo en `warehouse_entry_events` fija `created_at`, y un `check` limita `type` a `ingreso`, `alerta`, `despachado` y `resuelto`. Los tres tipos de estado solo se aceptan desde otro trigger (profundidad 2 o más); `alerta` se acepta de cualquiera, pero solo sobre un ingreso `en_stock`.
- Una comprobación previa detiene la migración (LT314) si hay filas que no cumplen las reglas, incluidos un ingreso con despacho que no esté `despachado` y un ingreso `despachado` sin despacho. Las filas existentes no se reescriben.
- Las migraciones aplicadas no se modifican: todo va en una migración nueva.

## Riesgos / Trade-offs

- La fecha de un ingreso de tercero es la del registro: no se registra un ingreso con fecha pasada. Si Operaciones lo necesita, es una decisión de producto (campo aparte) y no de esta migración.
- Exigir que el viaje esté entregado obliga a la función de bodega a crear el ingreso después de la entrega. Es lo que describe `WAREHOUSE.md`.
- Un despacho por carga impide enviar una carga en partes. Es el supuesto del MVP; las entregas parciales serían un modelo distinto.
- El cambio de contrato: la función de bodega (E10) crea ingresos y despachos, y no escribe el estado ni los eventos.

## Migration Plan

Una migración nueva, aplicada primero en local y luego en `logitrack-mvp` con autorización, después de contar las filas existentes de estas tablas.
