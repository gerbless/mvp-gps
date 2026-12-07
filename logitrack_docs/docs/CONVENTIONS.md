# Convenciones de código y de trabajo — LogiTrack MVP

Cubre parte de **E1** (estructura y convenciones) y aplica a todas las épicas.

## Estructura de carpetas

```
app/                      # Next.js App Router
  login/                  # ingreso
  auth/                   # confirmación de enlaces y contraseñas
  ops/                    # vistas de Operaciones
  cliente/                # vistas de Cliente
  conductor/              # vistas de Conductor (móvil)
components/               # componentes de interfaz compartidos
  ui/                     # base de shadcn/ui
lib/
  auth/                   # sesión, roles y acciones de autenticación
  users/                  # alta, perfil y administración de usuarios
  supabase/               # clientes (navegador, servidor y proxy)
proxy.ts                  # sesión en cada petición
supabase/
  migrations/             # SQL versionado
  functions/              # Edge Functions (una carpeta por función)
  templates/              # plantillas de correo de Auth
  tests/                  # pruebas SQL y de concurrencia
  seed.sql                # datos de demo
tests/                    # pruebas de páginas, funciones y configuración
openspec/                 # especificaciones y cambios
logitrack_docs/docs/      # esta documentación
.github/workflows/        # integración continua
```

Las pruebas unitarias de `lib/` van junto al código (`*.test.ts`).

Planificado, aún no existe: `lib/domain/` para la máquina de estados, los tipos y las validaciones del dominio (E6).

## Lenguaje y estilo

- **TypeScript estricto** (`strict: true`). Evitar `any`; tipar datos de Supabase (generar tipos desde el esquema con la CLI).
- **ESLint + Prettier**; el CI (`.github/workflows/ci.yml`) corre lint, formato, tipos, pruebas y build en cada PR y en cada push a `main`, y en otro job las pruebas de base de datos (`supabase/tests/run-all.sh`).
- Identificadores de código en inglés; textos de UI en español (es-CL).
- Componentes de UI con **shadcn/ui** + Tailwind; no reinventar componentes base.

## Base de datos

- Todo cambio de esquema es una **migración** en `supabase/migrations/` (nunca cambios manuales en la consola para algo que deba persistir).
- Nombres de tablas y columnas en `snake_case`, inglés.
- RLS **habilitada** en toda tabla de negocio antes de exponerla.
- Fechas en UTC (`timestamptz`).

## Reglas de negocio

- Se validan en el **servidor** (Edge Functions + triggers + RLS). El frontend valida para UX, no como única barrera.
- La definición de transiciones del viaje debe vivir en **un solo lugar** (`lib/domain`, planificado) y reutilizarse en la Edge Function y en los tests.

## Git

- Rama por tarea: `feat/MVP-<n>-breve-descripcion` (p. ej. `feat/MVP-38-trip-state-machine`).
- Conventional Commits en inglés e imperativo: `feat(trips): add trip transition edge function`. El ticket va en la rama y en el PR.
- PR por tarea, con descripción que enlaza el ticket de Jira y resume qué criterios de aceptación cumple.
- No commitear secretos ni `.env.local`. Mantener `.env.example` al día.

## Pruebas

- Pruebas de las reglas críticas: transiciones inválidas rechazadas, aislamiento por cliente (RLS), evidencia inmutable, idempotencia de notificaciones.
- Pruebas e2e del flujo completo de viaje y del flujo de bodega (E11).

## Definition of Done (por tarea)

- [ ] Cumple los criterios de aceptación del ticket.
- [ ] Migraciones (si aplica) aplican limpio sobre base nueva (`supabase db reset`).
- [ ] RLS correcta para las tablas tocadas. Una tabla nueva decide RLS, permisos y políticas según el dato que guarda y quién lo usa (guía en `AUTH_AND_ROLES.md`, «Tablas nuevas»), con sus casos en `rls_isolation_test.sql`.
- [ ] El CI pasa.
- [ ] Sin secretos en el código.
- [ ] PR enlaza el ticket y resume la decisión; supuestos documentados.
