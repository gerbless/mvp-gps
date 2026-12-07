# LogiTrack MVP

Plataforma de gestión de transporte, evidencia y trazabilidad. Esta es la versión **MVP** (prototipo funcional para licitación), desplegable en ~4 semanas sobre Supabase + Next.js.

> ⚠️ Este repositorio es el **MVP**, no el producto de producción. El producto completo (NestJS/Angular/AWS) está descrito en la especificación funcional v1.2 y es una vía paralela. Aquí el objetivo es un demo funcional estable, no la arquitectura definitiva.

---

## Qué es LogiTrack

Conecta a tres actores alrededor de un viaje de carga:

- **Operaciones**: administra clientes, conductores, vehículos; aprueba solicitudes, asigna y cierra viajes; gestiona la bodega.
- **Cliente**: crea solicitudes de transporte y hace seguimiento de sus viajes.
- **Conductor**: ejecuta el viaje y captura la evidencia (fotos y video) desde el navegador de su teléfono.

Su valor central es **demostrar con evidencia en qué estado salió y llegó la carga**, y avisar automáticamente por WhatsApp y correo en cada hito.

---

## Stack

| Capa | Tecnología |
|---|---|
| Base de datos, Auth, Storage | **Supabase** (PostgreSQL + Auth + Storage) |
| Lógica de negocio | **Supabase Edge Functions** (Deno/TypeScript) + funciones y triggers de Postgres |
| Frontend | **Next.js** (App Router) + TypeScript + Tailwind + shadcn/ui |
| Mensajería WhatsApp | **Twilio** (WhatsApp Business Platform, plantillas aprobadas) |
| Email | **Resend** |
| Mapa | **Mapbox** |
| Despliegue | **Vercel** (subdominio `logitrack-mvp.vercel.app`) |

No hay un backend Node/Express separado: la lógica vive en Edge Functions y en la base de datos (RLS + triggers). El frontend nunca es la única capa de validación de reglas de negocio.

---

## Estructura del repositorio

```
.
├── README.md
├── AGENTS.md                    # Cómo trabajan los agentes y mapa a las épicas de Jira
├── .github/
│   └── workflows/               # Integración continua
├── app/                         # Next.js App Router (rutas por rol)
├── components/                  # Componentes de interfaz
│   └── ui/                      # Base de shadcn/ui
├── lib/                         # Autenticación, usuarios y clientes de Supabase
├── proxy.ts                     # Sesión en cada petición
├── supabase/
│   ├── migrations/              # Migraciones SQL versionadas
│   ├── functions/               # Edge Functions (Deno)
│   ├── templates/               # Plantillas de correo de Auth
│   ├── tests/                   # Pruebas SQL y de concurrencia
│   └── seed.sql                 # Datos de demostración
├── tests/                       # Pruebas de páginas, funciones y configuración
├── openspec/                    # Especificaciones y cambios
└── logitrack_docs/
    └── docs/                    # Contexto de arquitectura para agentes (leer primero)
        ├── ARCHITECTURE.md      # Visión general y cómo encajan las piezas
        ├── ENVIRONMENT.md       # Variables de entorno, setup local, despliegue
        ├── DATA_MODEL.md        # Esquema de base de datos y relaciones
        ├── AUTH_AND_ROLES.md    # Autenticación, roles, permisos y RLS
        ├── TRIP_LIFECYCLE.md    # Máquina de estados del viaje y reglas de negocio
        ├── EVIDENCE_AND_STORAGE.md # Captura de evidencia y Storage
        ├── NOTIFICATIONS.md     # WhatsApp (Twilio), email (Resend), enlaces de evidencia
        ├── WAREHOUSE.md         # Módulo de bodega
        ├── MAP.md               # Mapa (Mapbox) y visibilidad
        └── CONVENTIONS.md       # Convenciones de código, estructura y Definition of Done
```

---

## Quickstart

```bash
# 1. Instalar dependencias
pnpm install

# 2. Configurar variables de entorno
cp .env.example .env.local   # completar con credenciales reales

# 3. Levantar Supabase local (requiere Docker)
pnpm db:start

# 4. Reconstruir la base local
pnpm db:reset                # aplica migrations/ + seed.sql

# 5. Correr la app
pnpm dev                     # http://localhost:3000
```

Requiere Node.js 24. pnpm se habilita una sola vez con `corepack enable`. La app base solo necesita los pasos 1, 2 y 5.

Cada push a `main` despliega en Vercel (`https://logitrack-mvp.vercel.app`).

Verificaciones: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` y `pnpm build`. GitHub Actions las ejecuta en cada pull request y en cada push a `main`, junto con la regresión de la base de datos (`bash supabase/tests/run-all.sh`, ver `logitrack_docs/docs/ENVIRONMENT.md`).

Detalle completo en [`logitrack_docs/docs/ENVIRONMENT.md`](logitrack_docs/docs/ENVIRONMENT.md).

---

## Gestión del trabajo (Jira)

El trabajo está desglosado en el proyecto **gps-mvp** (clave `MVP`) en 11 épicas (MVP-1 a MVP-11) y sus tareas. Cada documento de `logitrack_docs/docs/` corresponde a una o más épicas. Ver el mapa completo en [`AGENTS.md`](AGENTS.md).

---

## Orden de construcción recomendado

1. **E1 · Infraestructura** (base de todo) → [ENVIRONMENT.md](logitrack_docs/docs/ENVIRONMENT.md)
2. **E3 · Modelo de datos y RLS** → [DATA_MODEL.md](logitrack_docs/docs/DATA_MODEL.md), [AUTH_AND_ROLES.md](logitrack_docs/docs/AUTH_AND_ROLES.md)
3. **E2 · Autenticación y roles** → [AUTH_AND_ROLES.md](logitrack_docs/docs/AUTH_AND_ROLES.md)
4. **E4 · Maestros** → [DATA_MODEL.md](logitrack_docs/docs/DATA_MODEL.md)
5. **E5 · Solicitudes** y **E6 · Viajes** → [TRIP_LIFECYCLE.md](logitrack_docs/docs/TRIP_LIFECYCLE.md)
6. **E7 · App del conductor y evidencia** → [EVIDENCE_AND_STORAGE.md](logitrack_docs/docs/EVIDENCE_AND_STORAGE.md)
7. **E8 · Notificaciones** → [NOTIFICATIONS.md](logitrack_docs/docs/NOTIFICATIONS.md)
8. **E9 · Mapa** → [MAP.md](logitrack_docs/docs/MAP.md)
9. **E10 · Bodega** → [WAREHOUSE.md](logitrack_docs/docs/WAREHOUSE.md)
10. **E11 · Demo, QA y despliegue**

---

## Principios no negociables

- **Las reglas de negocio se validan en el servidor** (Edge Functions + triggers + RLS), nunca solo en el cliente.
- **Aislamiento de datos por rol y por cliente** vía Row Level Security.
- **La evidencia es inmutable**: no se edita ni se borra; una corrección agrega un archivo nuevo.
- **Idempotencia** en transiciones, subidas y notificaciones.
- **Fechas en UTC** en la base; se presentan en zona horaria local (America/Santiago).
