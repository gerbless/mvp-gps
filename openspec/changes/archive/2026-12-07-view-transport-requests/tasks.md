## 1. Estados y fechas

- [x] 1.1 `lib/requests/status.ts`: los seis estados con su etiqueta en español, validación del filtro `?estado=`; pruebas
- [x] 1.2 `lib/time/format.ts`: instante en hora de Santiago (`dd-mm-aaaa hh:mm`), con verano e invierno; pruebas

## 2. Lecturas

- [x] 2.1 `lib/requests/read.ts`: `listRequests` (más nuevas primero, límite 100, filtro por estado) y `findRequest` (con contactos); nulo si la lectura falla, `undefined` si no existe; pruebas

## 3. Pantallas

- [x] 3.1 `components/request-list.tsx` y `components/request-detail.tsx`, con distintivo de estado y datos por rol; pruebas
- [x] 3.2 Páginas `/cliente/requests`, `/cliente/requests/[id]`, `/ops/requests` y `/ops/requests/[id]` con comprobación de rol, aviso de servicio no disponible y «no encontrada»
- [x] 3.3 Enlace «Solicitudes» en `lib/auth/areas.ts` y su prueba
- [x] 3.4 Pruebas de las páginas por rol: acceso, vacío, filtro, más de cien, lectura que falla

## 4. Cierre

- [x] 4.1 `lint`, `format:check`, `typecheck`, `test` y `build` en verde; mutación sobre estados, fechas, lecturas y pantallas
- [x] 4.2 Revisión nativa de cuatro lentes menos una (riesgo, resiliencia, fiabilidad): aprobada, dos hallazgos informativos
