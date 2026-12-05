## 1. Base de datos (prueba primero)

- [x] 1.1 Funciones para listar, editar y (des)activar, solo para Operaciones activo
- [x] 1.2 Protección de la última cuenta de Operaciones, con prueba de concurrencia
- [x] 1.3 Eliminar la escritura directa de perfiles por la API

## 2. Aplicación (prueba primero)

- [x] 2.1 Lista de usuarios y enlace en la navegación
- [x] 2.2 Edición, desactivación y reactivación
- [x] 2.3 Edge Function `resend-invitation`, plantilla de correo y `/auth/confirm`

## 3. Cierre

- [x] 3.1 Actualizar `AUTH_AND_ROLES.md` y `ENVIRONMENT.md`
- [x] 3.2 Verificar `lint`, `typecheck`, `test`, `build`, pruebas SQL y el recorrido local
- [ ] 3.3 Con autorización, aplicar migración, desplegar la función y configurar la plantilla en `logitrack-mvp`
