## 1. Vehículos: datos y acciones

- [x] 1.1 `lib/vehicles/read.ts`: listar vehículos por patente y leer uno; devuelve nulo si no se puede leer
- [x] 1.2 `lib/vehicles/actions.ts`: crear, editar y activar o desactivar con comprobación de rol, validación y mensajes para patente vacía, repetida, tipo inválido y vehículo inexistente
- [x] 1.3 Pruebas de las acciones (casos de cada escenario del spec)

## 2. Vehículos: pantallas

- [x] 2.1 `app/ops/vehicles/page.tsx` con listado, aviso de servicio no disponible y formulario de alta
- [x] 2.2 Edición y activar o desactivar en `app/ops/vehicles/[id]`
- [x] 2.3 Pruebas de las páginas (acceso por rol, lista, vacío, estados)

## 3. Conductores

- [x] 3.1 `lib/drivers/read.ts`: conductores con teléfono, estado de la cuenta y patentes vigentes
- [x] 3.2 `app/ops/drivers/page.tsx` con listado, «Nuevo conductor» y enlace a la ficha
- [x] 3.3 El alta de usuarios lee `?role=` solo para preseleccionar el rol; valor inválido se ignora
- [x] 3.4 Pruebas del listado y de la preselección

## 4. Navegación y cierre

- [x] 4.1 Enlaces «Conductores» y «Vehículos» en `lib/auth/areas.ts` y su prueba
- [x] 4.2 Aislamiento por rol sobre vehículos: ya cubierto en `rls_isolation_test.sql` y `masters_test.sql`; sin cambios de esquema no hace falta otro caso
- [x] 4.3 `lint`, `format:check`, `typecheck`, `test` (648) y `build` en verde; mutación sobre las acciones y lecturas (40 mutaciones, 1 equivalente)
- [ ] 4.4 Evaluación de riesgo nativa del commit (sin elementos de riesgo alto: sin migraciones, sin contratos externos)
