## Why

La aplicación no permite iniciar sesión: el botón de la portada está deshabilitado y Supabase Auth conserva la configuración por defecto, con autorregistro abierto. MVP-18 (épica E2) habilita el acceso por email y contraseña, solo por invitación, y es la base de MVP-19 a MVP-23.

## What Changes

- Configurar Supabase Auth en `supabase/config.jsonc`: autorregistro desactivado, contraseña mínima de 8 caracteres y URLs de redirección.
- Agregar la plantilla de correo de invitación, en español, con enlace por `token_hash` hacia la aplicación.
- Agregar la pantalla de inicio de sesión y la acción de cerrar sesión.
- Agregar la ruta que confirma la invitación y la pantalla para crear la contraseña.
- Agregar la pantalla para cambiar la contraseña de una cuenta activa, con la contraseña actual.
- Aplicar la configuración de Auth al proyecto remoto, previa autorización explícita.
- Documentar el flujo y la forma de invitar un usuario de prueba.

Fuera de alcance: perfiles y roles (MVP-19), pantalla de alta de usuarios (MVP-20), guardas de ruta y layout por rol (MVP-21), perfil (MVP-22), renovación y expiración de sesión (MVP-23), recuperación de contraseña y SMTP propio.

## Capabilities

### New Capabilities
- `user-authentication`: inicio y cierre de sesión con email y contraseña, acceso solo por invitación y creación de contraseña.

### Modified Capabilities

Ninguna.

## Impact

- Código: `app/login/`, `app/auth/`, `app/page.tsx`, `lib/auth/`.
- Configuración: `supabase/config.jsonc`, `supabase/templates/invite.html`.
- Remoto: cambia la configuración de Auth de `logitrack-mvp`.
- Limitación: con el correo integrado de Supabase, el proyecto remoto solo envía a miembros del equipo de la organización y con un límite de pocos correos por hora. Invitar a terceros requiere un SMTP propio.
