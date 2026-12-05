## Why

El repositorio solo tiene documentación y migraciones: no existe aplicación web. MVP-13 (épica E1) crea la base sobre la que se construyen las vistas de Operaciones, Cliente y Conductor.

## What Changes

- Crear la aplicación Next.js (App Router) con TypeScript estricto en la raíz del repositorio.
- Configurar Tailwind CSS, ESLint y Prettier.
- Inicializar shadcn/ui con un conjunto base de componentes.
- Configurar los clientes de Supabase para navegador y servidor a partir de variables de entorno.
- Agregar `.env.example`, una página base y las instrucciones de ejecución local.

## Capabilities

### New Capabilities
- `web-app-foundation`: la aplicación se instala, corre en local, renderiza una página base, ofrece componentes de interfaz base y pasa lint y build.
- `supabase-client`: clientes de Supabase para navegador y servidor, configurados por entorno y sin secretos expuestos.

### Modified Capabilities

Ninguna.

## Impact

- Archivos nuevos en la raíz: `package.json`, configuración de Next.js, TypeScript, ESLint y Prettier, `app/`, `components/`, `lib/`, `.env.example`.
- Dependencias nuevas: Next.js, React, Tailwind CSS, shadcn/ui, `@supabase/supabase-js`, `@supabase/ssr`, Vitest.
- Herramienta nueva en el equipo local: pnpm.
- Sin cambios en la base de datos ni en el proyecto remoto de Supabase.
