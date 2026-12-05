## Context

La documentación de referencia está en `logitrack_docs/docs/`; `README.md` y `CONVENTIONS.md` la citan como `docs/`. El repositorio contiene además `supabase/` y archivos en la raíz (`README.md`, `AGENTS.md`). El proyecto remoto de Supabase ya existe (ver `logitrack_docs/docs/ENVIRONMENT.md`). En el equipo local hay Node 24 y pnpm no está instalado.

## Goals / Non-Goals

**Goals:**
- Cumplir los criterios de aceptación de MVP-13 con la estructura definida en `CONVENTIONS.md`.

**Non-Goals:**
- Login y roles (E2), incluido el refresco de sesión y la protección de rutas con `proxy.ts`.
- Esquema y tipos generados (E3).
- CI y despliegue en Vercel.

## Decisions

- **App en la raíz, sin `src/`.** Coincide con `CONVENTIONS.md`. Se descarta una subcarpeta o monorepo, innecesario para una sola aplicación.
- **Última versión estable de Next.js (16.x) con App Router.**
- **Generación en un directorio temporal y copia selectiva.** La raíz no está vacía y se deben conservar los archivos existentes.
- **pnpm mediante Corepack**, fijado en `packageManager`. Es el gestor que piden los documentos.
- **`@supabase/ssr`** para ambos clientes, con `getAll` y `setAll`. Se descarta usar solo `supabase-js`, que no comparte la sesión entre servidor y navegador.
- **Se mantiene el nombre documentado `NEXT_PUBLIC_SUPABASE_ANON_KEY`**; admite la anon key o la publishable key.
- **Identificadores en inglés y textos de interfaz en español (es-CL)**, según `CONVENTIONS.md`.
- **La documentación se mantiene en `logitrack_docs/docs/`.** Mover la carpeta queda fuera de este cambio.
- **Se desactivan `agentRules` y `agentUpgrade` de Next.js**, porque `next dev` inyectaba bloques de instrucciones en `AGENTS.md`.
- **Vitest** para la validación de configuración, de modo que esa regla se escriba con la prueba primero.

## Risks / Trade-offs

- Sin `proxy.ts` la sesión no se refresca en el servidor → todavía no hay autenticación; queda como requisito de E2.
- Las versiones recientes pueden cambiar opciones de las CLI → verificar con la ayuda y la documentación antes de ejecutar.

## Open Questions

- El ticket no define los "componentes base": se asume `button`, `card`, `input` y `label`.
