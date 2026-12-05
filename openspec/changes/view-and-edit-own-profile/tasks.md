## 1. Base de datos (prueba primero)

- [x] 1.1 Prueba SQL de `update_own_profile` (cambio válido, validaciones, conductor sin teléfono, sin permiso, ningún otro dato cambia) y de la marca de verificación, y verla fallar
- [x] 1.2 Migración con la función, ejecutable por `authenticated`, la columna y su disparador

## 2. Aplicación (prueba primero)

- [x] 2.1 Acción de servidor que guarda y traduce las respuestas
- [x] 2.2 Vista del perfil con organización para Cliente y vehículo para Conductor
- [x] 2.3 Páginas por área, formulario y enlace «Mi perfil» en la navegación

## 3. Cierre

- [x] 3.1 Actualizar `AUTH_AND_ROLES.md`
- [x] 3.2 Verificar `db reset`, pruebas SQL, `lint`, `typecheck`, `test`, `build` y el recorrido local con los tres roles
- [ ] 3.3 Con autorización explícita, aplicar la migración al remoto antes de integrar y comprobar en producción
