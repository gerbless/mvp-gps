## Why

Las migraciones ya están en el repositorio, pero no hay configuración de la CLI, nunca se levantaron en un entorno local desde este proyecto y el proyecto remoto no tiene ninguna aplicada. MVP-14 (épica E1) deja un flujo reproducible entre local y remoto.

## What Changes

- Inicializar la configuración de la Supabase CLI (`supabase/config.jsonc`) alineada con el proyecto remoto.
- Fijar la versión de la CLI como dependencia de desarrollo y agregar scripts de pnpm para el flujo habitual.
- Agregar un `supabase/seed.sql` sin datos, para que la reconstrucción local no dependa de un archivo ausente.
- Verificar que las migraciones se aplican desde cero en local.
- Aplicar las migraciones al proyecto remoto con `supabase db push`, previa autorización explícita.
- Documentar el flujo local, el remoto y sus límites.

## Capabilities

### New Capabilities
- `database-workflow`: migraciones versionadas, entorno local reproducible y aplicación controlada al proyecto remoto.

### Modified Capabilities

Ninguna.

## Impact

- Archivos: `supabase/config.jsonc`, `supabase/seed.sql`, `package.json`, `pnpm-lock.yaml`, documentación.
- Requiere Docker en ejecución para el entorno local.
- El proyecto remoto pasa de vacío a tener el esquema, las funciones, los triggers y las políticas RLS de las nueve migraciones existentes.
