## Context

El repositorio ya tiene los scripts `lint`, `format:check`, `typecheck`, `test` y `build`, Node 24 en `engines` y pnpm fijado en `packageManager`. No existe `.github/`. Vercel compila cada PR, pero no ejecuta lint ni pruebas.

## Goals / Non-Goals

**Goals:** que un PR muestre en GitHub si pasa las cinco verificaciones; que la documentación de estructura sea correcta.

**Non-Goals:** reemplazar el despliegue de Vercel, ejecutar la base local en CI, hacer obligatoria la verificación para mergear.

## Decisions

- **GitHub Actions** y no Vercel CI: funciona sobre el repositorio tal como está; Vercel CI exige Turborepo, que no se usa.
- **Un solo job con pasos en secuencia.** El proyecto es chico; varios jobs repetirían la instalación sin un ahorro claro.
- **Versiones tomadas de `package.json`** (Node de `engines`, pnpm de `packageManager`) para no duplicarlas en el workflow.
- **`pnpm install --frozen-lockfile`**, para que un lockfile desactualizado falle.
- **Permisos mínimos** (`contents: read`) y activación con `pull_request`, no `pull_request_target`.
- **Acciones de terceros fijadas por SHA**, con la versión en un comentario.
- **Variables de relleno** `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` definidas en el workflow. No son secretos ni apuntan a un proyecto real.
- **Pruebas de la configuración y la documentación** en Vitest, leyendo los archivos como texto, sin agregar un parser de YAML.

## Risks / Trade-offs

- [Una prueba o el build dependen de un archivo local de entorno sin que se note] → ejecutar las cinco verificaciones en una copia limpia antes de abrir el PR.
- [El workflow solo se puede comprobar de verdad en GitHub] → el PR de esta tarea es su primera ejecución; no se cierra MVP-17 hasta verla en verde.
- [Las pruebas SQL siguen siendo manuales] → proponer una tarea aparte.
- [Un PR en rojo se puede mergear igual] → activar la protección de rama es una decisión del propietario en GitHub.

## Migration Plan

Se activa al subir la rama. Para revertirlo se elimina el archivo del workflow.
