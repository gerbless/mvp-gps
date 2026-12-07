## Context

Cada script de actualización necesita una base «anterior a la migración», con datos viejos, y comprueba qué hace la migración sobre ellos. Hoy la obtiene con `supabase db reset --version <anterior>` y al final con `supabase db reset`. Medido en local: un reset ~28 s, la base 13 MB, un clon 0,5–0,8 s.

## Decisions

- **Plantilla por versión previa.** `tpl_<versión>_<hash>` se crea con un único reset a esa versión y un clon de `postgres`; el hash es el de los archivos de `supabase/migrations/` hasta esa versión, así la plantilla se reconstruye sola si cambian. Las plantillas se comparten entre scripts y ejecuciones.
- **Cómo se clona.** `postgres` tiene sesiones de los servicios de Supabase y el rol `postgres` no es superusuario, así que se usa `supabase_admin` conectado a `template1`: `alter database postgres allow_connections false`, cerrar sesiones, `create database … template postgres owner postgres` y `allow_connections true`. Con `owner postgres` las migraciones pueden escribir en `public`. Se reabre siempre, también si el clon falla.
- **Una base por script.** Cada script clona la plantilla a `up_<nombre>`, usa `psql -d` y `supabase migration up --db-url …/up_<nombre>`, y la elimina al terminar, también si falla. Como ya no tocan `postgres`, pueden correr en paralelo y se quita su reset final.
- **Un solo reset, y las plantillas lo sufren.** `supabase db reset` borra toda base que no sea `postgres`, plantillas incluidas, así que solo la versión más antigua que falta se construye con un reset; las posteriores se derivan clonando la plantilla anterior y aplicando con `psql` las migraciones intermedias (registrándolas en `schema_migrations`). Tras un reset, `postgres` avanza con `supabase migration up --local` y no con otro reset, que borraría las plantillas.
- **Ejecutor.** `run-all.sh` ejecuta en orden las pruebas SQL, las de concurrencia (comparten `postgres`, en serie) y las de actualización en paralelo; imprime el resultado y el tiempo de cada fase y sale distinto de cero si algo falla.
- **Solo local.** El ayudante comprueba que el contenedor local existe y no acepta URLs remotas.

## Risks

- Un clon cierra unas sesiones de servicios locales. Mitigación: se reabre la conexión siempre y los servicios reconectan; la prueba de viabilidad lo comprobó.
- Una plantilla vieja podría usarse con migraciones nuevas. Mitigación: el hash de migraciones forma parte de su nombre.
- Una base clonada que sobrevive a un fallo. Mitigación: limpieza al salir, y al empezar cada script elimina su propia base `up_<nombre>`.
- Una señal (Ctrl-C) mientras `postgres` está cerrada a sesiones nuevas. Mitigación: antes de construir cualquier plantilla se reabre `postgres`.
- Un bloqueo de un proceso muerto. Mitigación: el bloqueo es un enlace simbólico al pid de su dueño, se toma de forma atómica y solo se retira si sigue en manos del mismo dueño muerto; tras 15 minutos de espera falla con un mensaje.
- Un `db reset` borra también los clones en uso. Por eso `run-all.sh` construye todas las plantillas antes de lanzar los scripts en paralelo, y no los lanza si eso falla. Lanzados a mano y a la vez sin plantillas, el primero en necesitar un reset borraría los clones de los demás: conviene construirlas antes con `run-all.sh` o corriendo un script solo.
- Las plantillas dependen de las migraciones, no de `seed.sql` ni de la configuración: si cambian, `supabase db reset` las borra de todos modos.
