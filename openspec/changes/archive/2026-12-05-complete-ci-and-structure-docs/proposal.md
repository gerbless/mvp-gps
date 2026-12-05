## Why

MVP-17 exige lint, formato, estructura documentada y un CI que valide cada PR. Falta el CI: en los PR solo corren Vercel y GitGuardian, y desde Next 16 `next build` ya no ejecuta el lint. Además, parte de la documentación de estructura apunta a rutas que no existen.

## What Changes

- Workflow de GitHub Actions que, en cada PR y en cada push a `main`, ejecuta lint, formato, tipos, pruebas y build.
- El workflow no usa secretos: el build recibe valores de relleno para las variables públicas de Supabase.
- Corrección de las rutas a la documentación en `AGENTS.md` y `README.md`.
- `CONVENTIONS.md` describe las carpetas y la convención de commits que se usan hoy, y distingue lo planificado.
- `logitrack_docs/README.md`, copia desactualizada del README raíz, pasa a ser un índice breve.
- Pruebas que fallan si una ruta documentada deja de existir o si el workflow deja de ejecutar una verificación.

Fuera de alcance: pruebas SQL y de concurrencia en CI (requieren Docker y Supabase), pruebas e2e y reglas de protección de rama en GitHub.

## Capabilities

### New Capabilities
- `continuous-integration`: verificaciones automáticas en cada PR y estructura del repositorio documentada de forma correcta.

### Modified Capabilities
Ninguna.

## Impact

- Nuevo `.github/workflows/ci.yml`.
- `AGENTS.md`, `README.md`, `logitrack_docs/README.md`, `logitrack_docs/docs/CONVENTIONS.md`, `logitrack_docs/docs/ENVIRONMENT.md`.
- Dos pruebas nuevas en `tests/`.
- Sin cambios en la aplicación, la base de datos ni el despliegue.
