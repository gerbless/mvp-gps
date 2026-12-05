## 1. Configuración

- [x] 1.1 Desactivar el autorregistro, fijar la contraseña mínima y las URLs en `supabase/config.jsonc`
- [x] 1.2 Agregar la plantilla `supabase/templates/invite.html`

## 2. Aplicación (prueba primero)

- [x] 2.1 Validación de credenciales y contraseña en `lib/auth/`
- [x] 2.2 Pantalla `/login` y acciones de iniciar y cerrar sesión
- [x] 2.3 Ruta `/auth/confirm` y pantalla para crear la contraseña
- [x] 2.4 Portada con acceso a login o cierre de sesión
- [x] 2.5 Pantalla `/auth/change-password` y manejo de fallos del servicio en las pantallas de contraseña

## 3. Verificación y remoto

- [x] 3.1 Probar en local: invitación, contraseña, logout, login y rechazo de autorregistro
- [x] 3.2 Con autorización explícita, aplicar la configuración de Auth al remoto y comprobarla

## 4. Cierre

- [x] 4.1 Actualizar `AUTH_AND_ROLES.md` y `ENVIRONMENT.md`
- [x] 4.2 Verificar `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build`
