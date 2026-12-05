## Context

Un perfil desactivado ya no otorga rol (`app_role()`). El estado de activación vive en `auth.users`, que la API no expone. Reinvitar exige la clave de servicio.

## Goals / Non-Goals

**Goals:** que Operaciones administre las cuentas sin entrar al panel de Supabase y sin poder quedarse fuera.

**Non-Goals:** cambiar email o rol, eliminar usuarios y recuperar contraseñas.

## Decisions

1. **Listar, editar y (des)activar con funciones SQL** que comprueban que quien llama es Operaciones activo, como `update_own_profile`.
2. **Se elimina `profiles_ops_write`.** Operaciones conserva la lectura; escribir solo es posible mediante las funciones.
3. **La última cuenta de Operaciones se protege con un trigger** y un bloqueo, así vale para cualquier camino y dos desactivaciones simultáneas. Cuenta solo perfiles activos que pueden ingresar: contraseña elegida, email confirmado y cuenta sin eliminar ni bloquear. Otro trigger en `auth.users` rechaza eliminar (también con borrado lógico), bloquear o vaciar la última.
4. **Activada significa que la persona eligió su contraseña.** Al abrir el enlace, Auth guarda una contraseña aleatoria con el email aún sin confirmar; un trigger la marca como pendiente (`profiles.password_pending`) hasta que se escribe otra con el email confirmado. Una primera contraseña escrita con el email ya confirmado (tras un enlace para crearla) es la de la persona. Observado en local; el recorrido lo cubre.
5. **Reinvitar en una Edge Function.** Si la cuenta no está confirmada se reenvía la invitación; si está confirmada sin contraseña, Auth no permite invitar y se envía un enlace para crearla.
6. **El enlace `recovery` solo sirve a cuentas sin contraseña elegida:** la aplicación lo comprueba (`own_password_pending`) y, si no, cierra la sesión. La recuperación de contraseñas sigue fuera de alcance.
7. **El rol no se edita:** cambiarlo arrastra organización, registro de conductor y viajes.
8. **Desactivar usa `profiles.active`,** sin bloquear la cuenta en Auth: al ingresar se informa que está desactivada.

## Risks / Trade-offs

- La API pública de Auth permite a quien controle el correo cambiar la contraseña sin pasar por la aplicación.
- La marca depende del orden en que Auth escribe; una actualización de Supabase que lo cambie debe detectarse repitiendo el recorrido.
- Las cuentas que ya abrieron su enlace sin elegir contraseña antes de la migración figurarán como activas.
- El trigger también impide eliminar o bloquear desde el panel la última cuenta de Operaciones.
- Los correos reenviados consumen el límite de 100 por hora.
- La plantilla nueva debe configurarse en el remoto antes de usar el reenvío de cuentas confirmadas.
- Es un cambio de permisos: requiere pruebas SQL y verificación independiente.
