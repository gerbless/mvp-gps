## Why

MVP-27 pide las migraciones de bodega. Las tablas ya existen: ingresos, eventos de ingreso (de solo inserción) y despachos. Una auditoría contra los criterios del ticket y `WAREHOUSE.md` encuentra que la base todavía acepta datos que los vuelven débiles:

- **Ingreso:** nada liga el origen con el viaje. Un ingreso `viaje` puede ir sin viaje, uno `tercero` puede traer un viaje, y un mismo viaje puede ingresar varias veces. La fecha de ingreso la escribe el cliente, así que se puede fechar en el pasado y disparar o evitar la alerta de permanencia. El umbral acepta 0 o negativos y el dueño puede ir en blanco.
- **Despacho:** se puede despachar dos veces la misma carga, despachar una carga ya resuelta o usar como viaje de salida el mismo viaje de origen. Despachar no cambia el estado del ingreso.
- **Estado y eventos:** el estado puede retroceder, los ingresos y despachos se pueden editar o borrar, y los eventos tienen un `type` libre que nadie registra.

## What Changes

Una migración nueva, sin modificar las ya aplicadas.

Ingreso:
- `viaje` exige el viaje y `tercero` no lo admite. Un viaje ingresa una sola vez, y solo si llegó a `entregado` o `cerrado`.
- El dueño y el RUT, si viene, llevan texto; el umbral de días es mayor que 0.
- Un ingreso nace `en_stock`, con la fecha del servidor. El origen, el viaje y la fecha no se editan, y un ingreso no se borra.

Despacho:
- Una carga se despacha una sola vez y solo si está `en_stock`. El viaje de salida no puede ser el viaje de origen ni estar cancelado o rechazado al despachar.
- **BREAKING** (solo en la base): al despachar, la base pasa el ingreso a `despachado`; nadie cambia ese estado a mano. Los despachos son de solo inserción.

Estado y eventos:
- Solo hay `en_stock → despachado` (por el despacho) y `en_stock → resuelto` (a mano); los dos son finales.
- La base registra sola los eventos `ingreso`, `despachado` y `resuelto`. El `type` queda limitado a esos tres más `alerta`, que podrá registrar la función de alertas.

Además, pruebas SQL y de concurrencia y actualización de la documentación.

Fuera de alcance: permisos y RLS (MVP-28), la función programada de alertas y su repetición (E10), identificar al tercero más allá de nombre y RUT, y pantallas.

## Capabilities

### New Capabilities
- `warehouse-entries`: datos válidos y estado de un ingreso a bodega.
- `warehouse-dispatches`: despacho único de una carga a un viaje de salida.
- `warehouse-history`: eventos del ingreso registrados por la base.

### Modified Capabilities
Ninguna.

## Impact

- Nueva migración en `supabase/migrations/`, pruebas en `supabase/tests/` y ajuste de las pruebas existentes cuyos datos no cumplan las reglas.
- `logitrack_docs/docs/DATA_MODEL.md`, `WAREHOUSE.md` y `ENVIRONMENT.md`.
- Sin cambios en la aplicación ni en las Edge Functions: hoy nada escribe estas tablas.
- Cuando existan, las funciones de bodega (E10) crearán ingresos y despachos y no actualizarán el estado ni los eventos.
- La aplicación en `logitrack-mvp` requiere autorización aparte; antes se cuentan y revisan las filas existentes.

## Supuestos

- El ingreso de tercero queda con la fecha del servidor al registrarlo, sin fecha retroactiva.
- Un ingreso desde viaje exige que el viaje ya esté entregado.
- Un despacho por carga, sin entregas parciales.
