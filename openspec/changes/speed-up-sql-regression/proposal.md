## Why

La regresión SQL local tarda cerca de 40 minutos. Casi todo es `supabase db reset`: cada `*_upgrade_test.sh` reinicia la base varias veces (unas 30 entre los cinco) a ~28 s cada una, y termina con otro reset. La base pesa 13 MB: clonarla tarda menos de un segundo. El costo frena cada tarea y MVP-72 llevará estas mismas pruebas al CI.

## What Changes

- Ayudante compartido `supabase/tests/lib/clone.sh` que construye una base plantilla por versión previa, una sola vez, y entrega a cada prueba su propia base clonada.
- Los 5 `*_upgrade_test.sh` trabajan sobre su base clonada y dejan de reiniciar `postgres`; sus resets intermedios y el final desaparecen.
- Un ejecutor `supabase/tests/run-all.sh` que corre las pruebas SQL, las de concurrencia y las de actualización (estas en paralelo) y muestra el tiempo de cada fase.
- Medición antes y después, y documentación en `ENVIRONMENT.md`.
- Las pruebas de concurrencia y los `*_test.sql` siguen sobre `postgres`. No se toca el CI (MVP-72) ni el proyecto remoto.

## Capabilities

### New Capabilities
- `sql-regression`: cómo se ejecutan las pruebas SQL, de concurrencia y de actualización en local, con bases clonadas para las de actualización y un ejecutor único.

### Modified Capabilities

## Impact

- `supabase/tests/lib/clone.sh` y `supabase/tests/run-all.sh` (nuevos); `supabase/tests/*_upgrade_test.sh` (5).
- `logitrack_docs/docs/ENVIRONMENT.md`.
- Solo base local. Clonar cierra por un instante las sesiones de los servicios locales de Supabase, que se reconectan solas. Sin cambios de esquema, de migraciones ni de aplicación.
