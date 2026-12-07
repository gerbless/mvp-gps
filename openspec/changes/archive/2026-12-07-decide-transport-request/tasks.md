## 1. Base de datos

- [x] 1.1 Prueba SQL primero (`supabase/tests/decide_request_test.sql`): permisos por rol, aprobar, rechazar con motivo, motivo vacío y largo, idempotencia, decisión contraria y otros estados, ids inexistentes, filas intactas; observar el RED
- [x] 1.2 Migración `20261207010000`: columnas `decided_by` y `decided_at` con su `check`, y la función `decide_transport_request` con permisos solo para `authenticated`; la prueba pasa
- [x] 1.3 Prueba de concurrencia (`decide_request_concurrency_test.sh`): dos sesiones, aprobar y rechazar a la vez; una gana y la otra recibe `LT504`
- [x] 1.4 Prueba de actualización (`decide_request_upgrade_test.sh`, versión anterior `20261207000000`): las solicitudes existentes no cambian

## 2. Acciones

- [x] 2.1 `lib/requests/decide.ts` (`approveRequest`, `rejectRequest`): validación, mapeo de errores, `revalidatePath` de ambas áreas; pruebas primero
- [x] 2.2 `lib/requests/read.ts`: `decided_at` y quién decidió en el detalle; prueba de columnas

## 3. Pantallas

- [x] 3.1 `components/request-decision.tsx` (Aprobar y Rechazar con motivo) y su integración en el detalle de Operaciones
- [x] 3.2 Detalle: línea de decisión para el Cliente (fecha) y para Operaciones (fecha y quién)
- [x] 3.3 Pruebas de páginas por rol: controles solo para Operaciones y solo en `enviada`, línea de decisión, filas sin registro

## 4. Cierre

- [x] 4.1 `lint`, `format:check`, `typecheck`, `test` y `build` en verde; `supabase db reset` y `run-all.sh` completos; mutación sobre la función SQL y el código nuevo
- [x] 4.2 Evaluación de riesgo nativa (migración, ítem 4) y revisión si corresponde
