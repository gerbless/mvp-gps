## Why

Ya se pueden crear solicitudes (MVP-34), pero nadie puede verlas: ni el Cliente para saber en qué estado va su pedido ni Operaciones para decidir. Sin listado y detalle el recorrido de la demo se corta justo después de enviar.

## What Changes

- **Listado de solicitudes** en `/cliente/requests` y `/ops/requests`, las más nuevas primero (hasta 100, con un aviso si hay más). Cada fila muestra la fecha de retiro en hora de Santiago, origen → destino (nombre del sitio o dirección), la carga resumida y el estado en español (Enviada, Aprobada, Rechazada, En ejecución, Completada, Cancelada). Operaciones además ve el cliente. Cada fila lleva al detalle.
- **Filtro por estado** con `?estado=`, validado contra los seis estados; un valor desconocido se ignora y se muestra todo.
- **Detalle de solo lectura** en `/cliente/requests/[id]` y `/ops/requests/[id]`: estado y motivo de rechazo cuando aplica, cliente (solo Operaciones), origen y destino, fecha de retiro, carga, fecha de creación y los contactos agrupados (responsable de origen, responsable de destino y avisos). Un id inválido o de otra organización responde «no encontrada».
- **Navegación:** enlace «Solicitudes» en ambas áreas.
- Sin migraciones ni cambios de permisos: la base ya filtra por rol y cliente con RLS.
- Fuera de alcance: aprobar y rechazar (MVP-36), viajes de la solicitud (MVP-37), cancelar y editar, y paginación avanzada.

## Capabilities

### New Capabilities
- `request-list`: ver las solicitudes con su estado, filtrar por estado y abrir el detalle de cada una, por rol.

### Modified Capabilities
- `request-form`: la navegación del Cliente y de Operaciones suma el enlace «Solicitudes».

## Impact

- Código nuevo en `lib/requests/` (estados, lecturas), `lib/time/` (formato de fecha), `components/` y las rutas `app/cliente/requests` y `app/ops/requests`; cambio menor en `lib/auth/areas.ts` y su prueba.
- Pruebas de las etiquetas de estado, el formato de fecha, las lecturas y las páginas por rol.
- Solo lectura: no cambia datos, esquema ni permisos.
