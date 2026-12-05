## Why

MVP-20 solo cubre el alta. Operaciones no puede ver las cuentas creadas, corregir sus datos, desactivarlas ni reenviar una invitación vencida o ya usada (MVP-70).

Hoy además la política `profiles_ops_write` permite a Operaciones escribir cualquier columna de cualquier perfil directamente por la API, incluso desactivar o borrar la última cuenta de Operaciones.

## What Changes

- Lista de usuarios en `/ops/users` con nombre, email, rol, organización y estado: invitado, activo o desactivado.
- Edición de nombre, teléfono y, para un Cliente, su organización (una existente). El email y el rol no se editan.
- Desactivar y reactivar cuentas. Nadie puede dejar el sistema sin una cuenta de Operaciones activa y con contraseña.
- Reenvío de la invitación a quien todavía no creó su contraseña, incluso si el enlace anterior ya se abrió.
- Todo cambio pasa por funciones del servidor; se elimina la escritura directa de perfiles ajenos por la API.

Fuera de alcance: cambiar email o rol, eliminar usuarios, crear o renombrar organizaciones (MVP-4), asignar vehículos (MVP-31), recuperación de contraseña para cuentas activadas.

## Capabilities

### New Capabilities

- `user-administration`: listar, editar, desactivar, reactivar y reinvitar usuarios desde Operaciones.

### Modified Capabilities

Ninguna.

## Impact

- Migración nueva, Edge Function nueva `resend-invitation`, pantallas nuevas y enlace en la navegación de Operaciones.
- Plantilla de correo nueva y `/auth/confirm` acepta también su tipo de enlace.
- En el remoto requiere, con autorización aparte: migración, despliegue de la función y configurar la plantilla en Auth.
