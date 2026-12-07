## 1. Pruebas primero (deben fallar)

- [x] 1.1 `supabase/tests/incidents_exceptions_test.sql`: registrar como Operaciones y como conductor del viaje, autor y hora del servidor, tipo y descripción vacíos (`LT803`), conductor ajeno (`LT801`), viaje inexistente, viaje cerrado (`LT802`), roles sin permiso y sin sesión (`42501`), reintento con la misma clave, autorizar excepción (regla, motivo, autor), regla desconocida (`LT804`), motivo vacío (`LT316`), repetir la regla devuelve la primera, una regla no libera la otra, `INSERT`, `UPDATE` y `DELETE` directos rechazados, lectura por rol, `no_entregado` con una incidencia
- [x] 1.2 `supabase/tests/incidents_exceptions_concurrency_test.sh`: la misma excepción a la vez; la misma clave de incidencia a la vez
- [x] 1.3 `supabase/tests/incidents_exceptions_upgrade_test.sh`: desde la migración `20261207040000`; incidencias viejas sin descripción siguen ahí; excepciones repetidas detienen la migración sin dejar nada a medias
- [x] 1.4 Tests de las lecturas y las acciones (`lib/trips`): incidencias y excepciones con su autor, errores traducidos, reintentos, la cronología mezclada por hora
- [x] 1.5 Tests de la pantalla: secciones, formularios, cronología con las tres fuentes, cabecera con excepciones vigentes, errores por sección, viaje cerrado sin formularios

## 2. Migración

- [x] 2.1 Incidencias de solo agregar con guarda, `client_key` y restricción de descripción `not valid`; excepciones únicas por viaje y regla con aborto claro si ya hay repetidas
- [x] 2.2 `register_incident` y `authorize_exception` con sus permisos; cierre de la escritura directa y políticas de solo lectura; las pruebas de 1.1 a 1.3 pasan

## 3. Pantalla de Operaciones

- [x] 3.1 Lecturas de incidencias y excepciones, server actions y la cronología mezclada, con tests
- [x] 3.2 Secciones y formularios en `/ops/trips/[id]` y excepciones vigentes en la cabecera, con tests

## 4. Cierre

- [x] 4.1 Ajustar las pruebas SQL existentes que insertan incidencias o excepciones directamente; `run-all.sh` completo en verde
- [x] 4.2 `TRIP_LIFECYCLE.md`, `AUTH_AND_ROLES.md` y comandos de prueba en `ENVIRONMENT.md`
- [x] 4.3 `lint`, `format:check`, `typecheck`, `test` y `build` en verde; barrido de mutaciones
- [x] 4.4 Evaluación de riesgo nativa (ítems 2 y 3) y revisión: aprobada, hallazgos informativos R3-001/R4-001 corregidos

## 5. Entrega

- [x] 5.1 Commit, PR (#70) y migración aplicada a `logitrack-mvp` con autorización explícita y dry-run previo
- [x] 5.2 Archivar el cambio, comentar y cerrar MVP-41 en Jira
