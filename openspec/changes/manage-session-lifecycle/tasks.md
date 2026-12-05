## 1. Reproducción

- [x] 1.1 Reproducir en local, con un token de acceso vencido, que la sesión renovada no se guarda

## 2. Implementación (prueba primero)

- [x] 2.1 Proxy que renueva la sesión, entrega las cookies y cabeceras nuevas y no toca nada sin sesión
- [x] 2.2 Sesión rechazada: limpieza de cookies, redirección con aviso en páginas protegidas y conservación ante fallas
- [x] 2.3 Cierre de sesión limitado al dispositivo

## 3. Cierre

- [x] 3.1 Actualizar `AUTH_AND_ROLES.md`
- [x] 3.2 Verificar `lint`, `typecheck`, `test`, `build` y el recorrido local con tokens vencidos, sesiones revocadas y dos dispositivos
- [ ] 3.3 Comprobar en producción después de integrar
