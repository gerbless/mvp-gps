## 1. Medición inicial

- [x] 1.1 Medir el tiempo de la regresión completa actual por fase (SQL, concurrencia, actualización) y anotarlo: 2956 s (reset 32, SQL 14, concurrencia 64, actualización 2846)

## 2. Ayudante de clonado

- [x] 2.1 `supabase/tests/lib/clone.sh`: plantilla por versión y hash de migraciones, clon con `supabase_admin`, `owner postgres`, reapertura segura, limpieza de restos y comprobación de contenedor local
- [x] 2.2 Prueba del ayudante (`clone_test.sh`): reutiliza la plantilla, la reconstruye si cambia una migración, limpia tras un fallo, deja `postgres` intacta y falla sin contenedor

## 3. Scripts de actualización

- [x] 3.1 Pasar los 5 `*_upgrade_test.sh` a su base clonada (`psql -d`, `migration up --db-url`), sin resets de `postgres`
- [x] 3.2 Comprobar que cada uno sigue fallando cuando se rompe su migración (6 mutaciones, una por script y una de regla en `client_rut`) y que corren a la vez

## 4. Ejecutor y documentación

- [x] 4.1 `supabase/tests/run-all.sh` con tiempos por fase, paralelo en actualización y código de salida
- [x] 4.2 Documentar en `ENVIRONMENT.md` cómo correr todo o una prueba suelta, con el tiempo antes y después
- [x] 4.3 Regresión completa con `run-all.sh` en verde (31 pruebas, 508 s frente a 2956 s)
- [x] 4.4 Revisión independiente de los scripts (riesgo: concurrencia, ítem 4): sin bloqueantes; corregidos el bloqueo, la reapertura de `postgres`, el prebuild fallido y la lista vacía
