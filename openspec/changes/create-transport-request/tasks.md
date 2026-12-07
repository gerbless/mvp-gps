## 1. Base de datos

- [x] 1.1 Caso SQL primero: función `create_transport_request` (Cliente y Operaciones, cliente ajeno, otros roles, origen y destino, fecha, carga, contactos, atomicidad, idempotencia, aislamiento por cliente)
- [x] 1.2 Migración: columna `creation_key`, índice único parcial `(created_by, creation_key)` y función `create_transport_request` (`security invoker`), con permisos solo para `authenticated`
- [x] 1.3 Prueba de concurrencia: dos llamadas simultáneas con la misma clave dejan una solicitud
- [x] 1.4 Prueba de actualización: una base con solicitudes anteriores sin clave migra sin cambiarlas

## 2. Servidor

- [x] 2.1 `lib/time/santiago.ts`: de hora local de Santiago a UTC, con verano, invierno, hora inexistente y repetida
- [x] 2.2 `lib/requests/read.ts`: sitios del Cliente y clientes con sus sitios para Operaciones; nulo si no se puede leer
- [x] 2.3 `lib/requests/actions.ts`: `createRequest` con validación, normalización de teléfonos, conversión de hora y traducción de los códigos `LT401` a `LT406`
- [x] 2.4 Pruebas de la conversión de hora, las lecturas y la acción (un caso por escenario del spec)

## 3. Pantallas

- [x] 3.1 `components/request-form.tsx`: formulario compartido con sitio u otra dirección, contactos de aviso dinámicos, clave de creación, botón bloqueado al enviar
- [x] 3.2 `app/cliente/requests/new` y `app/ops/requests/new` con comprobación de rol y aviso de servicio no disponible
- [x] 3.3 Enlaces «Nueva solicitud» en `lib/auth/areas.ts` y sus pruebas
- [x] 3.4 Pruebas de las páginas y del formulario

## 4. Cierre

- [x] 4.1 `lint`, `format:check`, `typecheck`, `test` (934) y `build` en verde; todo el SQL en verde; mutación sobre la conversión de hora, la acción, las lecturas, el formulario y la función (90 mutaciones, 2 sobrevivientes interactivos de React sin prueba posible sin DOM)
- [ ] 4.2 Verificador independiente (migración, ítem 1) y evaluación de riesgo nativa con revisión si corresponde
