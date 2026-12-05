## 1. Configuración

- [x] 1.1 Agregar la CLI 3.5.0 como dependencia de desarrollo
- [x] 1.2 Generar `supabase/config.jsonc` con Postgres 17 y revisar que no contenga secretos
- [x] 1.3 Agregar `supabase/seed.sql` y los scripts `db:*`

## 2. Entorno local

- [x] 2.1 Levantar el entorno local y reconstruir la base desde cero (requiere Docker en ejecución)
- [x] 2.2 Verificar tablas con RLS y el bucket `evidence` privado
- [x] 2.3 Ejecutar la prueba SQL y registrar el resultado de cada caso

## 3. Remoto

- [x] 3.1 Ejecutar `supabase db push --dry-run` y revisar las migraciones pendientes
- [x] 3.2 Con autorización explícita, ejecutar `supabase db push`
- [x] 3.3 Comprobar `supabase migration list` y los avisos de seguridad del proyecto

## 4. Cierre

- [x] 4.1 Actualizar `ENVIRONMENT.md` y `README.md` con el flujo local y remoto
- [x] 4.2 Verificar `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build`
