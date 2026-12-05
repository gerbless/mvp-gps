## Context

`onboard-user` rechaza cualquier email con cuenta (`account_id`). `discard_account` solo elimina la cuenta que creó la misma petición.

## Goals / Non-Goals

**Goals:** que una cuenta sin perfil nunca impida dar de alta a esa persona con su rol.

**Non-Goals:** bloquear el panel de Supabase y administrar usuarios existentes.

## Decisions

1. **Reemplazar en lugar de adoptar.** Se elimina la cuenta y se invita de nuevo: así el enlace, la plantilla y los metadatos son los de la aplicación.
2. **Solo cuentas huérfanas.** Sin perfil, sin correo ni teléfono confirmado, sin inicios de sesión, sin bloqueo vigente y creadas hace más de 5 minutos, para no interferir con un alta en curso.
3. **Comprobar y eliminar en la base,** en una sola función con el mismo bloqueo por cuenta que el guardado del perfil.
4. **Sin trigger sobre `auth.users`.** Quien administra Supabase puede saltarlo y complica la creación de cuentas; la regla se documenta y el reemplazo corrige el resultado.

5. **Registrar cada eliminación** en el log de la función, solo con identificadores.

## Risks / Trade-offs

- El enlace de una invitación anterior deja de funcionar al reemplazar la cuenta.
- Si la invitación nueva falla (por ejemplo por límite de correos), la cuenta huérfana ya no existe y el alta se puede reintentar.
- Es un cambio que elimina cuentas: requiere pruebas de las condiciones y verificación independiente.
