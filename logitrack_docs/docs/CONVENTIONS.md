# Convenciones de código y de trabajo — LogiTrack MVP

Cubre parte de **E1** (estructura y convenciones) y aplica a todas las épicas.

## Estructura de carpetas

```
app/                      # Next.js App Router
  (auth)/login/           # login
  ops/                    # vistas de Operaciones
  cliente/                # vistas de Cliente
  conductor/              # vistas de Conductor (móvil)
components/               # UI reutilizable (shadcn/ui)
lib/
  supabase/               # clientes (browser, server), helpers de sesión
  domain/                 # máquina de estados, tipos del dominio, validaciones
  utils/
supabase/
  migrations/             # SQL versionado
  functions/              # Edge Functions (una carpeta por función)
  seed.sql                # datos de demo
tests/                    # e2e / integración
docs/                     # esta documentación
```

## Lenguaje y estilo

- **TypeScript estricto** (`strict: true`). Evitar `any`; tipar datos de Supabase (generar tipos desde el esquema con la CLI).
- **ESLint + Prettier**; el CI corre `lint` y `build` en cada PR.
- Identificadores de código en inglés; textos de UI en español (es-CL).
- Componentes de UI con **shadcn/ui** + Tailwind; no reinventar componentes base.

## Base de datos

- Todo cambio de esquema es una **migración** en `supabase/migrations/` (nunca cambios manuales en la consola para algo que deba persistir).
- Nombres de tablas y columnas en `snake_case`, inglés.
- RLS **habilitada** en toda tabla de negocio antes de exponerla.
- Fechas en UTC (`timestamptz`).

## Reglas de negocio

- Se validan en el **servidor** (Edge Functions + triggers + RLS). El frontend valida para UX, no como única barrera.
- La definición de transiciones del viaje vive en **un solo lugar** (`lib/domain`) y se reutiliza en la Edge Function y en los tests.

## Git

- Rama por tarea: `feat/MVP-<n>-breve-descripcion` (p. ej. `feat/MVP-38-trip-state-machine`).
- Commits en imperativo, referenciando el ticket: `MVP-38: add trip transition edge function`.
- PR por tarea, con descripción que enlaza el ticket de Jira y resume qué criterios de aceptación cumple.
- No commitear secretos ni `.env.local`. Mantener `.env.example` al día.

## Pruebas

- Pruebas de las reglas críticas: transiciones inválidas rechazadas, aislamiento por cliente (RLS), evidencia inmutable, idempotencia de notificaciones.
- Pruebas e2e del flujo completo de viaje y del flujo de bodega (E11).

## Definition of Done (por tarea)

- [ ] Cumple los criterios de aceptación del ticket.
- [ ] Migraciones (si aplica) aplican limpio sobre base nueva (`supabase db reset`).
- [ ] RLS correcta para las tablas tocadas.
- [ ] `lint` y `build` pasan.
- [ ] Sin secretos en el código.
- [ ] PR enlaza el ticket y resume la decisión; supuestos documentados.
