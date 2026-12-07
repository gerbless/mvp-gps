## Why

Las solicitudes se pueden crear (MVP-34) y ver (MVP-35), pero nadie decide sobre ellas: se quedan en «Enviada» para siempre y no se pueden convertir en viajes. Operaciones necesita aprobar o rechazar, el rechazo debe llevar un motivo, y el cliente debe ver el resultado.

Hoy la base solo tiene un `check` que exige motivo cuando el estado es `rechazada`. No existe ninguna regla de transición: con la política actual, Operaciones podría pasar una solicitud de `completada` a `enviada` con un `UPDATE` directo. La decisión es una regla de negocio, así que vive en la base (principio «servidor como autoridad»).

## What Changes

- **Función `decide_transport_request(p_request_id, p_decision, p_reason)`** (`security invoker`: RLS sigue siendo la autoridad). Solo Operaciones. Decide una solicitud `enviada` con bloqueo de la fila: la aprueba, o la rechaza con motivo obligatorio (1 a 500 caracteres sin contar espacios). Registra quién y cuándo decidió.
- **Idempotente:** repetir la misma decisión devuelve el resultado sin cambiar nada (ni el motivo, ni quién ni cuándo); la decisión contraria sobre una solicitud ya decidida se rechaza.
- **Migración aditiva:** columnas nulas `decided_by` y `decided_at`. No cambia ni borra datos existentes.
- **Acciones de servidor** `approveRequest` y `rejectRequest`, con mensajes en español. Al decidir se refrescan los listados y detalles de ambas áreas para que nadie vea una página en caché con el estado anterior.
- **Detalle de Operaciones:** con la solicitud en `enviada` aparecen el botón «Aprobar» y el formulario «Rechazar» con el motivo. Decidida, muestra quién y cuándo.
- **Detalle del Cliente:** además del estado y del motivo, muestra la fecha de decisión. No ve quién decidió.
- Fuera de alcance: crear los viajes al aprobar (MVP-37), cancelar o reabrir, notificaciones al cliente (E8) y bloquear los `UPDATE` directos de Operaciones (la política `for all` es anterior y afecta a otras épicas; queda como seguimiento).

## Capabilities

### New Capabilities
- `request-decision`: aprobar o rechazar una solicitud enviada, con motivo en el rechazo y registro de quién y cuándo decidió.

### Modified Capabilities
- `request-list`: el detalle muestra la decisión (fecha para el Cliente; fecha y quién para Operaciones) y, para Operaciones, los controles de decisión.

## Impact

- Migración nueva con dos columnas y una función; pruebas SQL, de concurrencia (dos sesiones decidiendo a la vez) y de actualización sobre datos anteriores.
- Código en `lib/requests/` (acciones y lectura), un componente de decisión y el detalle de solicitudes.
- Riesgo: ítem 4 (concurrencia: dos personas decidiendo a la vez). La migración es aditiva; aplicarla al remoto requiere autorización explícita.
