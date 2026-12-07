## Context

`transport_requests` tiene `status` (`enviada`, `aprobada`, `rechazada`, `en_ejecucion`, `completada`, `cancelada`) y `reject_reason`, con un `check` que exige motivo con texto cuando el estado es `rechazada`. Operaciones tiene una política `for all`; el Cliente solo lee las suyas y crea con estado `enviada`. No hay reglas de transición ni registro de quién decidió. MVP-37 creará los viajes de una solicitud `aprobada`.

## Decisions

- **Una función en la base, con los permisos de quien llama.** `decide_transport_request(p_request_id uuid, p_decision text, p_reason text) returns request_status` con `security invoker`, igual que `create_transport_request`: RLS sigue decidiendo qué se ve y qué se escribe, y la función concentra las reglas. Se revoca a `public` y `anon` y se concede a `authenticated`.
- **Pasos, en orden:**
  1. Solo `operaciones`; otro rol, `42501`.
  2. `p_decision` debe ser `aprobada` o `rechazada`; si no, `LT501`.
  3. Lee la solicitud con `for update`; si no existe o no se ve, `LT502`.
  4. Rechazo: el motivo, sin espacios en los extremos (incluido el espacio duro ` `), debe medir de 1 a 500 caracteres; si no, `LT503`. La aprobación ignora el motivo y guarda `null`.
  5. Si la solicitud ya tiene esa misma decisión, devuelve su estado sin cambiar nada (idempotencia).
  6. Si no está en `enviada`, `LT504` («ya fue decidida»).
  7. Actualiza `status`, `reject_reason`, `decided_by = auth.uid()` y `decided_at = now()`.
- **Concurrencia.** El bloqueo `for update` serializa a dos personas que deciden a la vez: la segunda espera, ve la solicitud ya decidida y, según su decisión, recibe el mismo resultado (misma decisión) o `LT504` (contraria). Se prueba con dos sesiones reales.
- **Columnas de registro.** `decided_by uuid references profiles (id)` y `decided_at timestamptz`, nulas, con un `check` de que van juntas (`(decided_by is null) = (decided_at is null)`). Las solicitudes ya decididas antes de esta migración quedan sin ellas y la pantalla no muestra decisión; no se inventan datos.
- **Sin cerrar los `UPDATE` directos.** Operaciones sigue pudiendo escribir la tabla con la política actual. Cerrarlo toca otras épicas; queda como seguimiento anotado en el PR.
- **Acciones de servidor** (`"use server"`, solo exportan funciones asíncronas): `approveRequest` y `rejectRequest` reciben `{id, reason}` del formulario, validan el id (UUID) y el motivo (recorte, 1 a 500) antes de llamar a la base, mapean `LT501`–`LT504` y `42501` a mensajes en español, y registran en el log solo el código. Tras decidir llaman a `revalidatePath` para los listados y detalles de ambas áreas.
- **Interfaz.** Un componente de cliente `RequestDecision` con dos formularios (`useActionState`): «Aprobar» sin campos y «Rechazar» con un `textarea` de motivo (`maxLength` 500, requerido). Solo se renderiza cuando el estado es `enviada` y el rol es Operaciones; el detalle ya se refresca con `revalidatePath`, así que tras decidir los controles desaparecen.
- **Lectura del detalle.** Se agregan `decided_at` y `decider:profiles!decided_by(full_name)` a las columnas del detalle. RLS de `profiles` decide quién ve el nombre; la pantalla del Cliente no lo muestra.
- **Resultado visible al cliente.** Ya ve el estado y el motivo (MVP-35); se suma la fecha de decisión.

## Risks

- **Concurrencia:** dos decisiones simultáneas. Mitigado con el bloqueo de la fila y probado con dos sesiones.
- **Migración sobre datos existentes:** aditiva (columnas nulas, función nueva); no toca filas. Se prueba una actualización sobre una base con la versión anterior y datos.
- **Ruta paralela:** los `UPDATE` directos de Operaciones evitan la función. Aceptado y documentado como seguimiento.
