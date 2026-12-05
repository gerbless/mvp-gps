## Why

MVP-18 permite iniciar sesión, pero la aplicación no sabe quién entra. La tabla `profiles`, el enum `user_role` y las políticas RLS ya existen (MVP-14), pero nada obliga a que un usuario Cliente tenga organización, un perfil desactivado conserva sus permisos y el frontend no lee el rol. MVP-19 cierra esas brechas y es la base de MVP-20 y MVP-21.

## What Changes

- Migración nueva que exige `client_id` para el rol `cliente` y lo prohíbe en los demás.
- `app_role()` y `app_client_id()` dejan de devolver valores para perfiles desactivados.
- Lectura tipada del perfil en `lib/auth/` y rol visible en la portada.
- Una cuenta sin perfil o desactivada ve un aviso y no obtiene ningún rol.
- Prueba SQL de las reglas de perfiles y documentación de cómo asignar el primer perfil de Operaciones.
- Aplicar la migración al proyecto remoto, previa autorización explícita.

Fuera de alcance: alta de usuarios desde la aplicación (MVP-20), guardas de ruta y layout por rol (MVP-21), pantalla de perfil (MVP-22), renovación de sesión (MVP-23) y reglas de conductores y vehículos (MVP-4).

## Capabilities

### New Capabilities
- `user-roles`: perfil y rol de cada cuenta, vínculo del usuario Cliente con su organización y lectura del rol desde la aplicación.

### Modified Capabilities

Ninguna.

## Impact

- Base de datos: una migración sobre `profiles` y las funciones auxiliares de RLS.
- Código: `lib/auth/`, `app/page.tsx`.
- Documentación: `AUTH_AND_ROLES.md`, `DATA_MODEL.md`, `ENVIRONMENT.md`.
- Remoto: la cuenta de prueba creada en MVP-18 no tiene perfil y verá el aviso hasta que se le asigne uno.
