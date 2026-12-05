## Why

Hoy una persona nueva se invita desde el panel de Supabase y su perfil se crea a mano con SQL. Operaciones necesita dar de alta clientes y conductores desde la aplicación, con cuenta, perfil e invitación en un solo paso (MVP-20).

## What Changes

- Pantalla para Operaciones con el formulario de alta: email, nombre, rol y los datos que ese rol exige.
- Alta ejecutada por una Edge Function que comprueba que quien la pide es de Operaciones, envía la invitación y crea el perfil.
- Para el rol Cliente: elegir una organización existente o crearla en el mismo formulario (nombre y RUT opcional).
- Para el rol Conductor: teléfono obligatorio y registro en `drivers`.
- Función SQL que crea organización, perfil y conductor en una sola transacción; si falla, se elimina la cuenta recién invitada.
- Enlace a la pantalla desde la portada, visible solo para Operaciones.
- Despliegue de la función y de la migración al proyecto remoto, previa autorización explícita.

Fuera de alcance: listar, editar, desactivar o reinvitar usuarios; mantenimiento de organizaciones y sitios (MVP-30); conductores y vehículos (MVP-31, MVP-32); guardas de ruta y layout por rol (MVP-21); límite de envío de correos (MVP-68).

## Capabilities

### New Capabilities
- `user-onboarding`: alta de usuarios por Operaciones, con validación de datos, invitación y creación conjunta del perfil.

### Modified Capabilities

Ninguna.

## Impact

- Base de datos: una migración con la función de alta, ejecutable solo por el servidor.
- Servidor: primera Edge Function del proyecto (`supabase/functions/onboard-user/`).
- Código: ruta `app/ops/users/new/`, acción en `lib/`, enlace en `app/page.tsx`.
- Pruebas: Vitest para la lógica de la función, prueba SQL y recorrido local con el runtime de Edge Functions.
- Documentación: `AUTH_AND_ROLES.md`, `ENVIRONMENT.md`.
- Relacionado: reduce el hueco de MVP-69 para las altas hechas desde la aplicación; las hechas desde el panel siguen sin perfil.
