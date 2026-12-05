## Context

El autorregistro está desactivado y no hay disparador que cree perfiles. Invitar exige la clave `service_role`. `profiles` se relaciona 1:1 con `auth.users`, `cliente` exige `client_id` y `drivers.id` referencia a `profiles`. Todavía no existe `supabase/functions/` ni una pantalla de maestros.

## Goals / Non-Goals

Goals: alta desde la aplicación con autorización en el servidor y sin cuentas a medias.
Non-Goals: administración de usuarios u organizaciones existentes.

## Decisions

### Edge Function, no clave de servicio en Next.js
`AGENTS.md` exige Edge Functions para acciones con efectos. La Server Action llama a `onboard-user` con la sesión de la persona, y la función usa la `service_role` que Supabase le entrega. Alternativa: usar la `service_role` en una Server Action de Vercel; evita desplegar funciones, pero copia la clave más poderosa a otro proveedor. Se descarta.

### La función revalida quién llama
Lee el usuario a partir del token recibido y su perfil con ese mismo token, y exige `operaciones` activo. No confía en nada que envíe el formulario sobre quién es.

### Orden: validar, invitar, guardar
1. Autorizar y validar (incluida la organización elegida o el nombre nuevo) y comprobar con `account_id` que el email no tenga cuenta: Auth, al invitar una cuenta pendiente, devuelve esa misma cuenta y la compensación la borraría.
2. `inviteUserByEmail`.
3. Función SQL `onboard_user_records` que inserta organización nueva, perfil y conductor en una transacción, ejecutable solo por `service_role`.
4. Si el paso 3 falla, o el paso 2 no da una respuesta clara pero la cuenta existe, descartarla con `discard_account`: comprueba el perfil y elimina en una sola operación, con el mismo bloqueo por cuenta que `onboard_user_records`, de modo que nunca se elimine una cuenta con perfil. Cada invitación lleva un identificador de la petición en los metadatos de la cuenta (Auth conserva el de quien la creó), y solo esa petición puede descartarla: otra podría estar guardando todavía su perfil. El correo puede haber salido, pero su enlace deja de servir.

Alternativa descartada: consultar el perfil y luego eliminar con la API de administración; entre ambas llamadas otra alta puede crear el perfil.

### Nombre de organización único
Un índice único sobre `organization_key(name)` (sin distinguir mayúsculas ni espaciado) impide organizaciones repetidas aunque dos altas lleguen a la vez. La comprobación previa usa la misma función, para no enviar una invitación que la base va a rechazar.

### Lógica separada del runtime
`handler.ts` recibe sus dependencias y no importa nada de Deno, de modo que Vitest cubre autorización, validación y compensación. `index.ts` solo conecta el runtime.

### Supuestos
- Operaciones puede crear los tres roles.
- El teléfono es obligatorio solo para conductores (destino de WhatsApp) y se pide en formato internacional, por ejemplo `+56912345678`.
- La organización se crea con nombre y RUT opcional; su mantenimiento completo es MVP-30.

## Risks / Trade-offs

- Primer despliegue de una Edge Function: requiere autorización y credenciales de la persona, que no se guardan en el repositorio.
- El límite de correos de Auth puede frenar varias altas seguidas (MVP-68).
- Si la respuesta del paso 3 se pierde, el descarte encuentra el perfil y el alta se da por hecha.
- Si el descarte falla, puede quedar una cuenta sin perfil: se informa como alta incompleta, se registra en el log y lo cubre MVP-69.
- Si la función se interrumpe después de invitar, o Auth crea la cuenta después de que se buscó, puede quedar una cuenta sin perfil y el reintento informa que ya existe: lo cubren MVP-69 y MVP-70.
- Si la petición que creó la cuenta falla por sus propios datos mientras otra del mismo email todavía guarda, ambas fallan sin dejar cuenta; un reintento funciona.
- `discard_account` borra en `auth.users` y deja que las claves foráneas limpien el resto de los datos de la cuenta.

## Migration Plan

Aplicar la migración, desplegar la función y recién entonces publicar la pantalla; antes del despliegue, el alta informaría falla del servicio sin afectar el resto de la aplicación.
