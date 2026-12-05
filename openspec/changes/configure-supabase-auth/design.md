## Context

Existen los clientes de `@supabase/ssr` en `lib/supabase/`, las tablas de identidad y las políticas RLS. No hay pantallas de autenticación ni proxy de Next.js.

## Goals / Non-Goals

**Goals:** cumplir los tres criterios de MVP-18: login y logout, invitación para crear contraseña y ausencia de autorregistro.

**Non-Goals:** roles, perfiles, guardas, proxy de renovación de sesión, recuperación de contraseña y SMTP propio.

## Decisions

- Server Actions para iniciar sesión, cerrar sesión y guardar la contraseña: las cookies se escriben en el servidor y el formulario no necesita lógica en el cliente.
- Invitación con `token_hash` y `verifyOtp` en el Route Handler `/auth/confirm`, el patrón de Supabase para SSR. El enlace por defecto deja la sesión en el fragmento de la URL, que el servidor no puede leer.
- `/auth/confirm` solo acepta `type=invite` y usa un destino interno fijo; no hay parámetro de redirección que abusar.
- La validación vive en funciones puras en `lib/auth/`, probadas con Vitest.
- Textos de la interfaz en español, como el resto de la aplicación.
- La invitación de prueba se envía desde Supabase Studio (local) o el panel (remoto); la pantalla de alta es MVP-20.

- `require_current_password` y `secure_password_change` activados: la protección vive en Supabase, porque un control solo en la aplicación se evita llamando a Auth con la sesión robada. La sesión de una invitación queda exenta.
- `/auth/change-password` permite el cambio en cuentas activas enviando `current_password`.

## Risks / Trade-offs

- Sin proxy, la sesión no se renueva en el servidor: al vencer el token habrá que volver a entrar. Lo resuelve MVP-23.
- El correo integrado del remoto solo llega a miembros del equipo. La verificación completa se hace en local (bandeja de pruebas en el puerto 54324).
- `supabase config push` envía los valores locales. Antes de aplicar se revisa el diff y el remoto usa `https://logitrack-mvp.vercel.app` como `site_url`. La configuración remota se aplica desde el panel, según `ENVIRONMENT.md`.
- Por verificar: si el plan actual permite editar plantillas de correo en el remoto sin SMTP propio. Si no lo permite, se documenta y queda pendiente junto con el SMTP.

## Migration Plan

Sin migraciones de base de datos. La configuración remota se aplica después del merge y se revierte restaurando los valores anteriores en el panel.
