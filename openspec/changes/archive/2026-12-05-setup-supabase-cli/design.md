## Context

Hay nueve migraciones en `supabase/migrations/` y una prueba en `supabase/tests/state_machine_test.sql`, sin `config.jsonc` ni `seed.sql`. El proyecto remoto `logitrack-mvp` (Postgres 17) no tiene migraciones aplicadas; el bucket `evidence` se creó manualmente en MVP-12. En el equipo está la CLI 3.5.0 y Docker instalado pero detenido.

## Goals / Non-Goals

**Goals:**
- Cumplir los criterios de aceptación de MVP-14.

**Non-Goals:**
- Cambiar el modelo de datos o las políticas RLS (E3). Los defectos que aparezcan se informan.
- Datos de demostración (E11), Edge Functions, tipos generados y CI.

## Decisions

- **CLI como dependencia de desarrollo con versión exacta (3.5.0).** Garantiza el mismo comportamiento en cada equipo. Se descarta depender solo de la instalación global de Homebrew.
- **Scripts `db:start`, `db:stop`, `db:reset`, `db:status` y `db:push:dry`.** No se agrega un script que escriba en el remoto: `supabase db push` se ejecuta a mano.
- **`major_version = 17`** en `config.jsonc`, igual que el remoto.
- **Analytics desactivado en local.** El proyecto no lo usa y, con él activo, dos de tres `db reset` fallaron por tiempo de espera de Storage; sin él, las reconstrucciones siguientes terminaron bien.
- **`seed.sql` con solo un comentario**; los datos llegan en E11.
- **El bucket creado manualmente se conserva**: la migración usa `on conflict do nothing`.
- **La prueba SQL existente se ejecuta tal cual** contra la base local. Convertirla a pgTAP queda para E3.

## Risks / Trade-offs

- `db push` lleva al remoto el esquema completo, que se solapa con E3 → el remoto no tiene tablas ni usuarios; se revisa con `--dry-run` y se pide autorización antes.
- Una migración aplicada no se edita: las correcciones posteriores requieren una migración nueva.
- Las migraciones nunca se probaron desde la CLI → si fallan en local, no se aplica nada al remoto.

## Migration Plan

1. Verificar en local desde cero.
2. `supabase db push --dry-run` y revisión.
3. Con autorización, `supabase db push`.
4. Comprobar el historial y los avisos de seguridad del proyecto.

No hay reversión automática. Ante un fallo se corrige con una migración nueva.

## Open Questions

- `db push` puede pedir la contraseña de la base; si ocurre, la ingresa el responsable.
