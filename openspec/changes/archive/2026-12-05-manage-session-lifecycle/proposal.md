## Why

La aplicación no renueva la sesión en el servidor. Cuando el token de acceso vence (1 hora), una página puede renovarlo al leerlo, pero no puede guardar el resultado en las cookies: cada visita siguiente vuelve a usar el token antiguo y depende de la tolerancia de Supabase Auth a esa reutilización, lo que puede terminar en cierres de sesión inesperados. Además, una sesión que ya no sirve lleva al inicio de sesión sin explicar el motivo.

## What Changes

- `proxy.ts` de Next.js que renueva la sesión antes de cada página y guarda las cookies nuevas, sin permitir que se almacenen en caché respuestas que las contengan.
- Una sesión vencida o revocada se elimina de las cookies; si la persona pedía una página protegida, llega a `/login` con un aviso.
- Una falla del servicio no cierra la sesión.
- «Cerrar sesión» cierra solo la sesión de ese dispositivo. Hoy cierra todas las sesiones de la persona.

Fuera de alcance: límites de duración o de inactividad de la sesión (configuración de Supabase Auth); renovación automática en pestañas sin actividad; cerrar sesiones de otros dispositivos a pedido; correos de Auth (MVP-68).

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities
- `user-authentication`: renovación de la sesión, sesión vencida o revocada y alcance del cierre de sesión.

## Impact

- Código: `proxy.ts` (nuevo), `lib/supabase/`, `lib/auth/actions.ts` y `app/login/page.tsx`.
- Pruebas: Vitest para el proxy y el cierre de sesión, y recorrido local con tokens vencidos y sesiones revocadas.
- Documentación: `AUTH_AND_ROLES.md`.
- Sin migraciones ni cambios en el proyecto remoto.
