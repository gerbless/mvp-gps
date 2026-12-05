## Why

Las personas solo ven su nombre y rol, y no pueden corregir sus datos sin pedirlo a Operaciones. El conductor tampoco ve qué vehículo tiene asignado (MVP-22).

## What Changes

- Vista «Mi perfil» en cada área: nombre, email, rol y teléfono.
- El Cliente ve además su organización; el Conductor, la patente y el tipo de su vehículo asignado, o que no tiene uno.
- Cada persona puede editar su nombre y su teléfono. Email, rol, organización, estado y vehículo no se editan.
- Función en la base de datos que actualiza solo esos dos datos del propio perfil, y los valida.
- Enlace «Mi perfil» en la navegación de los tres roles.
- Preparación para verificar el teléfono por WhatsApp (MVP-71): marca de verificación que se borra al cambiar el teléfono, que solo el servidor puede poner, y estado visible en el perfil.
- Aplicación de la migración al proyecto remoto, previa autorización explícita.

Fuera de alcance: enviar o comprobar códigos por WhatsApp (MVP-71); cambiar el email; editar perfiles ajenos (MVP-70); asignar vehículos (MVP-32); foto de perfil.

## Capabilities

### New Capabilities
- `user-profile`: consulta de los datos propios y edición de los datos básicos permitidos.

### Modified Capabilities
- `role-navigation`: la navegación de cada rol ofrece «Mi perfil».

## Impact

- Base de datos: una migración con la función de actualización del perfil propio, la columna `phone_verified_at` y su disparador.
- Código: `app/{ops,cliente,conductor}/profile/`, componentes compartidos, acción de servidor en `lib/` y `lib/auth/areas.ts`.
- Pruebas: Vitest para pantalla y acción, prueba SQL de la función y recorrido local.
- Documentación: `AUTH_AND_ROLES.md`.
