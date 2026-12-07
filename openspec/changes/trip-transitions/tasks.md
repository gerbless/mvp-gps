## 1. Pruebas primero (observar el RED)

- [x] 1.1 `supabase/tests/trip_transitions_test.sql`: equivalencia del mapa (11×11 contra el mapa anterior), matriz de roles (Operaciones, conductor propio y ajeno, cliente, anónimo), motivo obligatorio y su recorte, `no_entregado` con y sin incidencia, destino `asignado` y rechazo, idempotencia, `UPDATE` directo sujeto a la misma guarda, exentos sin usuario, viaje inexistente, evento por transición y ninguno por una rechazada
- [x] 1.2 `supabase/tests/trip_transitions_concurrency_test.sh`: aceptar y cancelar a la vez, dos aceptaciones iguales, dos cierres iguales; un solo evento por transición aplicada
- [x] 1.3 `supabase/tests/trip_transitions_upgrade_test.sh`: desde la migración anterior con viajes y eventos de varios estados; los eventos no cambian, motivo nulo y el mapa sigue igual

## 2. Migración

- [x] 2.1 `trip_transition_rule`, y `validate_trip_transition` que la usa sin cambiar qué permite
- [x] 2.2 `trip_events.reason` y `record_trip_event` que la rellena, con el motivo de la variable de transacción
- [x] 2.3 Guarda de actor sobre `trips` (rol, conductor propio, motivo, incidencia) solo con `auth.uid()`
- [x] 2.4 `transition_trip` con sus permisos; las pruebas de 1.1 a 1.3 pasan

## 3. Regresión y documentación

- [x] 3.1 Ajustar las pruebas existentes que la guarda afecte; `run-all.sh` completo en verde
- [x] 3.2 `TRIP_LIFECYCLE.md` (API, quién hace qué, motivo) y comandos de prueba en `ENVIRONMENT.md`; `AUTH_AND_ROLES.md` si corresponde
- [x] 3.3 `lint`, `format:check`, `typecheck`, `test` y `build` en verde; barrido de mutación sobre la migración
- [ ] 3.4 Evaluación de riesgo nativa (ítem 2) y revisión si corresponde

## 4. Entrega

- [ ] 4.1 Commit, PR y migración aplicada a `logitrack-mvp` con autorización explícita (dry-run primero)
- [ ] 4.2 Archivar el cambio, comentar y cerrar MVP-38 en Jira
