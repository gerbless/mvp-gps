## 1. Base de datos (prueba primero)

- [x] 1.1 Prueba SQL de `onboard_user_records` (los tres roles, organización nueva, rechazo sin permiso, sin datos parciales) y verla fallar
- [x] 1.2 Migración con la función, ejecutable solo por `service_role`

## 2. Edge Function (prueba primero)

- [x] 2.1 `handler.ts` con pruebas de autorización, validación, email existente, compensación y fallas del servicio
- [x] 2.2 `index.ts` y configuración de la función

## 3. Aplicación (prueba primero)

- [x] 3.1 Acción de servidor que llama a la función y traduce sus respuestas
- [x] 3.2 Pantalla `/ops/users/new` y enlace en la portada solo para Operaciones

## 4. Cierre

- [x] 4.0 Resolver las observaciones de la revisión: descarte atómico, invitación sin respuesta, nombres comparados por la base y prueba de concurrencia con dos sesiones

- [x] 4.1 Documentar el flujo de alta y el despliegue de la función
- [x] 4.2 Verificar `db reset`, pruebas SQL, `lint`, `typecheck`, `test`, `build` y el recorrido local con invitación
- [x] 4.3 Con autorización explícita, aplicar la migración y desplegar la función al remoto, y comprobar un alta
  - Migración y función aplicadas en `logitrack-mvp` el 2026-12-05; PR #14 publicado y alta comprobada en producción el mismo día
