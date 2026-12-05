## Context

Las migraciones de MVP-14 definen `user_role`, `profiles`, `app_role()`, `app_client_id()` y las políticas `profiles_select_own`, `profiles_ops_select` y `profiles_ops_write`. La aplicación no consulta `profiles`.

## Goals / Non-Goals

**Goals:** cumplir los criterios de MVP-19: cada usuario operativo tiene perfil con rol, el usuario Cliente está ligado a su organización y el rol se puede leer desde el frontend.

**Non-Goals:** crear usuarios desde la aplicación, redirigir según el rol y editar el perfil.

## Decisions

- Sin disparador ni rol por defecto sobre `auth.users`: una invitación desde el panel no trae un rol confiable, y `user_metadata` lo puede editar la propia persona. Una cuenta sin perfil no tiene permisos. MVP-20 creará la cuenta y el perfil juntos desde el servidor.
- La regla del vínculo con la organización es una restricción `check` en `profiles`: vale para cualquier camino de escritura.
- El corte de perfiles desactivados se hace en `app_role()` y `app_client_id()`, que usan las políticas. `profiles_select_own` se mantiene para que la persona pueda saber que su cuenta está desactivada.
- La aplicación lee el perfil con la sesión de la persona y RLS, sin la clave `service_role`.
- Un fallo al leer el perfil no se interpreta como cuenta sin rol: se informa como fallo del servicio.

## Risks / Trade-offs

- [El criterio "cada usuario tiene perfil" no queda garantizado por la base hasta MVP-20] → la cuenta sin perfil queda sin acceso y se documenta cómo asignarlo.
- [Las políticas que no consultan `app_role()` podrían seguir permitiendo acceso a un perfil desactivado] → revisarlas durante la implementación y cubrirlas en la prueba SQL.
- [La restricción falla si ya hay filas inconsistentes en remoto] → comprobarlas antes de aplicar la migración.

## Endurecimiento de permisos

La revisión encontró huecos previos a este cambio y se cierran aquí: `trip_has_exception()` conserva su firma porque la usa la máquina de estados, y solo responde a Operaciones o al servidor, reconocido por el rol de base de datos en uso (`service_role` o SQL directo) y no por la ausencia de claims; la ejecución se revoca a `anon`. `app_is_trip_driver()` exige un perfil de conductor activo. Se revoca `TRUNCATE` a `anon` y `authenticated`, incluidos los privilegios por defecto de las tablas que cree `postgres`. Los de `supabase_admin` no se pueden cambiar desde una migración; la prueba falla si otro dueño crea una tabla en `public`.
