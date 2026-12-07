## 1. Pruebas primero (deben fallar)

- [x] 1.1 `supabase/tests/assign_trip_test.sql`: asignar `pendiente`, evento y asignación abierta, el conductor lo ve y otro no, roles sin permiso y sin sesión (`42501`), viaje inexistente (`LT701`), estados no asignables (`LT702`), conductor inactivo, sin rol conductor e inexistente (`LT703`), vehículo inactivo e inexistente (`LT704`), `UPDATE` directo con recurso inactivo, viaje existente sin cambio de par no bloqueado, reasignar `asignado`, reintento sin duplicados
- [x] 1.2 `supabase/tests/assign_trip_concurrency_test.sh`: mismo par a la vez; pares distintos a la vez
- [x] 1.3 `supabase/tests/assign_trip_upgrade_test.sh`: desde la migración `20261207030000`; viajes con recursos hoy inactivos siguen su curso

## 2. Migración

- [x] 2.1 Guarda `trips_resources_guard` (conductor activo de rol `conductor`, vehículo activo)
- [x] 2.2 `assign_trip` con sus permisos; las pruebas de 1.1 a 1.3 pasan

## 3. Pantalla de Operaciones

- [x] 3.1 Lectura de conductores y vehículos disponibles y server action de asignar, con tests
- [x] 3.2 Formulario en `/ops/trips` para viajes `pendiente`, con tests

## 4. Cierre

- [x] 4.1 Ajustar las pruebas existentes que la guarda afecte; `run-all.sh` completo en verde
- [x] 4.2 `TRIP_LIFECYCLE.md` y comandos de prueba en `ENVIRONMENT.md`
- [x] 4.3 `lint`, `format:check`, `typecheck`, `test` y `build` en verde; barrido de mutaciones
- [x] 4.4 Evaluación de riesgo nativa (ítem 2) y revisión si corresponde

## 5. Entrega

- [x] 5.1 Commit, PR y migración aplicada a `logitrack-mvp` con autorización explícita
- [x] 5.2 Archivar el cambio, comentar y cerrar MVP-39 en Jira
