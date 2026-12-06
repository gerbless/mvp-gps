## 1. Viajes: nacimiento e idempotencia

- [x] 1.1 Escribir `supabase/tests/trip_rules_test.sql` con los casos de `trip-integrity` y verlos fallar
- [x] 1.2 Crear la migración `20261206060000_trip_rules.sql` con `guard_trip_creation` y `creation_key`

## 2. Evidencia de salida y excepciones

- [x] 2.1 Agregar a la prueba los casos de `departure-evidence` y `trip-exceptions` y verlos fallar
- [x] 2.2 Agregar a la migración `departure_evidence_complete`, la columna `rule`, `trip_has_exception(uuid, text)`, `guard_trip_exception`, la inmutabilidad y el precheck
- [x] 2.3 Ajustar `api_permissions_test.sql` y `vehicle_usage_test.sql`, que usan excepciones
- [x] 2.4 Prueba de actualización (`trip_rules_upgrade_test.sh`): el precheck se detiene con excepciones previas y una base sin ellas migra

## 3. Verificación y documentación

- [x] 3.1 Mutaciones de triggers, funciones y permisos, con 0 sobrevivientes
- [x] 3.2 Actualizar `TRIP_LIFECYCLE.md`, `EVIDENCE_AND_STORAGE.md`, `DATA_MODEL.md` y `ENVIRONMENT.md`
- [x] 3.3 Reconstruir la base local y dejar en verde todas las pruebas SQL, de concurrencia y de actualización, y las verificaciones del proyecto
- [x] 3.4 Verificación independiente y revisión nativa

## 4. Remoto (requiere autorización)

- [ ] 4.1 Contar excepciones y viajes existentes, comprobar con `db push --dry-run`, aplicar y verificar
