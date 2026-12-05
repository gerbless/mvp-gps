## 1. Reproducción

- [x] 1.1 Reproducir en local que una cuenta sin perfil bloquea el alta de su email

## 2. Implementación (prueba primero)

- [x] 2.1 Función en la base que reemplaza solo cuentas huérfanas, con pruebas SQL
- [x] 2.2 `onboard-user` recupera la cuenta huérfana y distingue la cuenta activada sin perfil
- [x] 2.3 Mensaje en la pantalla de alta

- [x] 2.4 No reemplazar cuentas bloqueadas, registrar cada eliminación y probar la confirmación por teléfono

## 3. Cierre

- [x] 3.1 Actualizar `AUTH_AND_ROLES.md`: invitaciones solo desde la aplicación
- [x] 3.2 Verificar `lint`, `typecheck`, `test`, `build`, pruebas SQL y el recorrido local
- [x] 3.3 Con autorización, aplicar migración y desplegar `onboard-user` en `logitrack-mvp`
- [x] 3.4 Con autorización, comprobar en `logitrack-mvp` que no quedan cuentas sin perfil
