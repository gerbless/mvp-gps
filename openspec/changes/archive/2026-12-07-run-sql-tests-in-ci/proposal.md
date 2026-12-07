## Why

Las reglas de la base de datos (RLS, permisos, funciones, triggers, concurrencia y actualización desde cada migración) tienen una regresión completa, `supabase/tests/run-all.sh` (MVP-73), pero solo se ejecuta a mano en local. El CI de GitHub (MVP-17) corre lint, formato, tipos, pruebas de la aplicación y build, y nada más: un pull request puede romper una política de RLS o una función con el CI en verde, y nadie se entera hasta que alguien corre la regresión.

El ejecutor ya descubre las pruebas por patrón de nombre y sale distinto de cero si algo falla, así que lo que falta es que GitHub lo ejecute.

## What Changes

- **Job `database` en `.github/workflows/ci.yml`**, separado de `checks` y en paralelo, en cada pull request y en cada push a `main`: instala dependencias desde el lockfile, levanta la base local de Supabase en el runner con el CLI fijado en `package.json` y ejecuta `bash supabase/tests/run-all.sh`, el mismo comando que en local. `run-all.sh` reconstruye la base con las migraciones y el seed, de modo que cada ejecución parte de una base nueva.
- **Sin secretos ni remoto:** permisos de solo lectura, ninguna variable ni secreto del proyecto, y ni `--remote` ni `--linked` en ningún paso. Todo ocurre en contenedores del runner.
- **Una prueba nueva corre sin tocar una lista:** el job no nombra pruebas; `run-all.sh` las descubre por patrón (`*_test.sql`, `*_concurrency_test.sh`, `*_upgrade_test.sh`).
- **Diagnóstico en CI:** cuando una prueba falla y la variable `CI` está definida, `run-all.sh` imprime el log completo de esa prueba. Hoy solo da el nombre y la primera línea de error, y en un runner no hay otra forma de ver más.
- **Documentación:** `ENVIRONMENT.md` explica que CI ejecuta el mismo `run-all.sh` y cómo reproducirlo en local.
- Fuera de alcance: marcar el check como obligatorio de `main` (es un cambio de configuración del repositorio en GitHub; el ticket lo pide «una vez estable» y se hace aparte, con autorización explícita) y las pruebas e2e (MVP-63 y MVP-64).

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities
- `continuous-integration`: el workflow también ejecuta la regresión de la base de datos en un job propio, sin secretos y sin tocar el proyecto remoto.
- `sql-regression`: el ejecutor muestra el log de las pruebas que fallan cuando corre en CI.

## Impact

- `.github/workflows/ci.yml` (job nuevo), `supabase/tests/run-all.sh` (log de fallos en CI), `tests/project-ci.test.ts` (que hoy supone un solo job) y `logitrack_docs/docs/ENVIRONMENT.md`.
- Cada pull request pasa a ejecutar un job de unos 10 a 20 minutos, en paralelo al de la aplicación.
- Riesgo: ítem 5 (entrega y entorno: CI). El job nuevo no se vuelve obligatorio; si fallara por razones del runner no bloquea nada hasta que se agregue a los checks obligatorios.
