# database-workflow Specification

## Purpose
Definir cómo se versiona el esquema, cómo se reproduce el entorno local y cómo se aplican las migraciones al proyecto remoto.
## Requirements
### Requirement: Migraciones versionadas
El esquema SHALL definirse mediante migraciones versionadas en `supabase/migrations/`, aplicadas en orden.

#### Scenario: Historial en el repositorio
- **WHEN** se revisa el repositorio
- **THEN** la configuración de la CLI y todas las migraciones están bajo control de versiones, y el estado local de la CLI no lo está

### Requirement: Entorno local reproducible
El proyecto SHALL levantar un entorno local de Supabase que aplique las mismas migraciones del repositorio con una versión fijada de la CLI.

#### Scenario: Reconstrucción desde cero
- **WHEN** se ejecutan `pnpm db:start` y `pnpm db:reset` con Docker en ejecución
- **THEN** ambos terminan sin errores, las tablas de negocio tienen RLS habilitada y el bucket `evidence` existe como privado

#### Scenario: Reglas del esquema
- **WHEN** se ejecuta `supabase/tests/state_machine_test.sql` sobre la base local recién reconstruida
- **THEN** las transiciones inválidas y las modificaciones de evidencia fallan, y las transiciones válidas se completan

### Requirement: Aplicación controlada al remoto
Las migraciones SHALL aplicarse al proyecto remoto con `supabase db push`, revisando antes los cambios pendientes y solo con autorización explícita del responsable.

#### Scenario: Revisión previa
- **WHEN** se ejecuta `supabase db push --dry-run`
- **THEN** se listan las migraciones pendientes sin modificar el proyecto remoto

#### Scenario: Historial alineado
- **WHEN** finaliza `supabase db push`
- **THEN** `supabase migration list` muestra las mismas versiones en local y en remoto

#### Scenario: Protección de datos remotos
- **WHEN** se necesita reconstruir una base desde cero
- **THEN** se usa únicamente la base local; el flujo del proyecto no incluye `db reset` contra el remoto

