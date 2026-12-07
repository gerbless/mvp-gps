## Context

`run-all.sh` ya reinicia la base local, ejecuta las pruebas SQL, las de concurrencia y las de actualización (estas en paralelo, cada una sobre su base clonada), muestra el tiempo de cada fase y sale distinto de cero si algo falla. Habla con el contenedor `supabase_db_mvp-gps`, cuyo nombre sale de `project_id` en `supabase/config.jsonc`, así que es el mismo en el runner. El CLI de Supabase está fijado en `package.json` y `run-all.sh` lo usa desde `node_modules/.bin`.

El workflow actual tiene un job `checks` (lint, formato, tipos, pruebas, build), sin secretos, con acciones fijadas por commit y `tests/project-ci.test.ts` que comprueba esas garantías leyendo el archivo.

## Goals / Non-Goals

**Goals:**
- Que cada pull request y cada push a `main` ejecuten la misma regresión de base de datos que se corre en local, con el mismo comando.
- Que un fallo deje el job en rojo y deje ver por qué.
- No usar secretos ni tocar el proyecto remoto.

**Non-Goals:**
- Hacer obligatorio el check en `main`, e2e, o acelerar más la regresión.

## Decisions

- **Job separado `database`**, no pasos dentro de `checks`. Los checks de la aplicación siguen saliendo en pocos minutos, un fallo de base de datos no tapa el estado de la aplicación, y el check se podrá marcar como obligatorio por separado.
- **El job ejecuta `bash supabase/tests/run-all.sh` y nada más sobre las pruebas.** No lista archivos ni reimplementa la lógica; así una prueba nueva corre sola y local y CI no pueden divergir.
- **Instalación con `pnpm install --frozen-lockfile` y el CLI de `node_modules`**, no una acción de terceros para instalar Supabase. No se agrega ninguna acción nueva: se reutilizan las ya fijadas por commit (checkout, pnpm, setup-node).
- **`supabase start` con los servicios que ninguna prueba usa excluidos** (`-x`), para acortar el arranque y la descarga de imágenes. La lista se decide en la simulación local: solo se excluye un servicio si la regresión completa sigue pasando igual sin él. Si un servicio resultara necesario para el esquema (por ejemplo, el esquema de `auth` o el de `storage` los crean sus servicios), se deja.
- **`run-all.sh` reconstruye la base al empezar** (`db reset`), aunque `supabase start` ya aplicó migraciones y seed: así el comando es idéntico en local y en CI, y la regresión no depende de cómo se arrancó.
- **Log del fallo solo en CI:** con `CI` definida, `run-all.sh` imprime al final el log de cada prueba que falló, con un encabezado con su nombre. En local no cambia nada (quien corre a mano puede repetir la prueba suelta). No usa `if:` ni `continue-on-error` en el workflow.
- **Plazo del job: 30 minutos**, el doble de lo esperado, para que un runner lento no lo corte y uno colgado no consuma la cuota.
- **`tests/project-ci.test.ts`** pasa a leer el workflow por jobs: el de la aplicación conserva sus garantías y el de base de datos añade las suyas (sin secretos, sin remoto, sin lista de pruebas, mismas acciones fijadas, plazo definido).

## Risks / Trade-offs

- **Runner más lento que local:** las pruebas de concurrencia esperan con plazos de unos 10 s y las de actualización corren en paralelo. Un runner de 2 CPU podría volverlas inestables. Se vigilan las primeras ejecuciones antes de pedir que el check sea obligatorio; por eso eso queda fuera de este cambio.
- **Descarga de imágenes en cada ejecución:** suma minutos al job. Aceptado: un caché de imágenes agrega complejidad y se evalúa solo si el tiempo molesta.
- **El binario del CLI:** el paquete `supabase` 3.5.0 no tiene script de instalación: el binario de Linux llega como dependencia opcional (`@supabase/cli-linux-x64`) ya fijada en `pnpm-lock.yaml`, así que `allowBuilds` no interviene. Si faltara, `supabase start` fallaría en su propio paso, a la vista; no hace falta un paso previo de comprobación.
- **Lo único que prueba el job de verdad es su primera ejecución en GitHub;** la simulación local no reproduce el runner. Se observa con `gh run watch` al abrir el PR.
