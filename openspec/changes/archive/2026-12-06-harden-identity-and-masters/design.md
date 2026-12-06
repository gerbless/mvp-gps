## Context

Las tablas de maestros están en `20261204213802_identity_and_masters.sql` y las de viajes en `20261204213803_requests_and_trips.sql`, ya aplicadas. `trips` tiene un `driver_id` y un `vehicle_id`. Los eventos de viaje no los inserta ningún trigger, así que no sirven como única fuente de las fechas de uso. `drivers.assigned_vehicle_id` solo lo usa la política `vehicles_conductor_select`.

## Goals / Non-Goals

**Goals:** que la base rechace por sí sola datos incoherentes y conserve quién tuvo y quién usó cada vehículo.

**Non-Goals:** pantallas, Edge Functions de asignación y revisión general de permisos.

## Decisions

- Migraciones nuevas; el historial aplicado no se reescribe.
- Rol de conductor: triggers en `drivers` y en el cambio de `profiles.role`, bloqueando la fila del perfil.
- Patente: índice único sobre la patente normalizada (mayúsculas, solo letras y números). El texto se guarda como se escribió.
- Borrado de cliente: la clave foránea de `sites` deja de ser `on delete cascade`.
- Asignaciones: tabla `driver_vehicle_assignments` (conductor, vehículo, desde, hasta, quién). Quitar una asignación la cierra; las filas no se borran ni se reabren. Solo puede haber una vigente por par conductor y vehículo. Los valores actuales de `assigned_vehicle_id` se copian antes de eliminar la columna.
- Uso real: tabla `vehicle_usage` (una fila por viaje) que escribe solo un trigger sobre `trips`: se abre al pasar a `aceptado` y se cierra, con su resultado, al pasar a `entregado` o `no_entregado`.
- Destino: `vehicle_usage` referencia el viaje, la solicitud y los sitios de origen y destino, y copia nombre y dirección al aceptar. Así la relación permite consultar y una edición posterior de la solicitud o del sitio no reescribe el historial.
- Viaje activo: estados `aceptado`, `en_origen`, `en_transito` y `en_destino`. Se garantiza con índices únicos parciales sobre conductor y sobre vehículo, que resisten la concurrencia.
- Un viaje fuera de `pendiente`, `cancelado` y `rechazado` exige conductor y vehículo. Al poner o cambiar el par, un trigger crea la asignación si falta, marcada como originada por un viaje; queda vigente hasta que Operaciones la quite. Hoy solo Operaciones y el servidor pueden escribir viajes.
- Una asignación no se puede quitar mientras un viaje sin finalizar (`pendiente` a `en_destino`) use ese conductor y ese vehículo.
- Solo un viaje `entregado` puede pasar a `cerrado`, y no se puede crear un viaje ya cerrado. Cerrar no decide el resultado del uso.
- Datos anteriores: un viaje cerrado con registro de no entrega queda como `no_entregado`; sin prueba de entrega ni de no entrega, la migración se detiene.
- El historial impide borrar la cuenta de un conductor (o de quien lo asignó); la cuenta se desactiva.
- RLS en las dos tablas nuevas: Operaciones lee y gestiona asignaciones; el conductor lee lo propio; nadie escribe el uso directamente.

## Decisiones confirmadas por el responsable

- Un conductor puede tener varios viajes en `asignado`; no puede aceptar otro sin finalizar el activo.
- Un viaje `entregado` pendiente de cierre, o `no_entregado`, está finalizado.
- Un vehículo no puede estar en dos viajes activos.
- El vehículo del viaje debe estar asignado al conductor y se asigna solo si falta.
- Un viaje no entregado jamás cuenta como entregado.

## Risks / Trade-offs

- El conductor hoy no puede leer solicitudes ni sitios → ve su uso con el origen y destino copiados; ampliar el acceso queda para MVP-28.
- La migración falla si el remoto ya tiene datos que violan una regla → consultar antes de aplicarla y decidir cada caso.
- Reglas sobre `trips` adelantadas desde MVP-25 y MVP-29 → esas tareas las verifican en vez de repetirlas.
- Los códigos de error nuevos aún no tienen mensaje en la interfaz → E4 y E6 los traducirán.

## Migration Plan

Aplicar y probar en local. En el remoto: consultas previas de cumplimiento, `db push --dry-run` y `db push`, con autorización. Revertir requiere una migración que restaure la columna desde las asignaciones y quite las reglas.
