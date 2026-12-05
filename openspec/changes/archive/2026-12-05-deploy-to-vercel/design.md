## Context

La cuenta de Vercel (equipo `ger-bless-projects`) no tiene proyectos ni muestra espacios de nombres de GitHub conectados. `logitrack-mvp.vercel.app` responde `DEPLOYMENT_NOT_FOUND`, por lo que no hay un despliegue allí. El repositorio es privado, usa pnpm 12.26.0 declarado en `packageManager` y exige `engines.node >=22.0.0`. La base de datos está en `sa-east-1`.

## Goals / Non-Goals

**Goals:**
- Cumplir los criterios de aceptación de MVP-15.

**Non-Goals:**
- Dominio propio, CI de `lint` y `build` en cada PR, despliegue de Edge Functions.
- Configurar URLs de autenticación en Supabase (E2).

## Decisions

- **Integración Git nativa de Vercel**, sin flujo propio en GitHub Actions: es lo que pide el criterio de despliegue automático.
- **`engines.node` pasa a `24.x`.** Con `>=22.0.0` Vercel elige la versión más reciente (26.x), distinta de la usada en desarrollo. Cambia el mínimo local documentado de Node.js 22 a 24.
- **`ENABLE_EXPERIMENTAL_COREPACK=1`** para compilar con la versión de pnpm del repositorio.
- **`vercel.json` con `regions: ["gru1"]`** (São Paulo), junto a la base de datos. Se usa JSON para no agregar la dependencia `@vercel/config`.
- **Variables en Production y Preview:** solo la URL y la clave publicable de Supabase, además de Corepack. `SUPABASE_SERVICE_ROLE_KEY`, la cadena de conexión y las claves de terceros se agregan cuando exista código que las use.
- **Protección de despliegues:** se mantiene la predeterminada de Vercel; la URL de producción queda pública.

## Risks / Trade-offs

- Los despliegues de vista previa usan el mismo proyecto Supabase que producción → hoy no hay datos y todas las tablas tienen RLS; debe revisarse antes de cargar datos reales.
- Siguen abiertos los avisos de seguridad del proyecto Supabase informados en MVP-14, y la aplicación publicada expone la clave publicable → se tratan en E3.
- Corepack es experimental en Vercel → si falla, se informa el error antes de cambiar de gestor o versión.
- El subdominio puede no estar disponible al crear el proyecto → se informa la URL asignada.
- Las condiciones de uso del plan Hobby para un proyecto de licitación no quedaron confirmadas en la documentación consultada → las revisa el responsable.

## Migration Plan

1. Cambios de repositorio con pruebas.
2. Con autorización, autorizar la aplicación de GitHub, crear el proyecto y cargar las variables.
3. Verificar un despliegue de vista previa de la rama.
4. Tras integrar el PR, verificar el despliegue de producción y la URL pública.

Reversión: restaurar un despliegue anterior en Vercel o revertir el commit.

## Authorization

El responsable aprobó la especificación el 2026-12-05 y pidió implementar las tareas, incluida la creación del proyecto en `ger-bless-projects` con la sesión de Vercel conectada.

## Observations

Al crear el proyecto, Vercel desplegó `main` (commit `85de916`) directamente a producción, antes de este cambio: con funciones en `iad1` y `engines.node >=22.0.0`. La URL pública respondió HTTP 200.

## Open Questions

- La conexión con GitHub puede requerir que el responsable instale la aplicación de Vercel en el navegador.
