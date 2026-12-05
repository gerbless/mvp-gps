# Arquitectura — LogiTrack MVP

## Visión general

LogiTrack MVP es una aplicación web (Next.js) respaldada por Supabase. No existe un servidor backend tradicional: la lógica de negocio se reparte entre **Edge Functions** (acciones con efectos y reglas complejas), **funciones y triggers de Postgres** (invariantes de datos) y **políticas RLS** (autorización por fila). El frontend consume Supabase directamente para lecturas y escrituras simples, y llama a Edge Functions para acciones que cambian estado o disparan efectos.

```mermaid
flowchart TD
    subgraph Cliente["Navegador (Next.js en Vercel)"]
        OPS["Vistas Operaciones"]
        CLI["Vistas Cliente"]
        DRV["Vistas Conductor (móvil)"]
    end

    subgraph Supabase
        AUTH["Auth (JWT)"]
        DB[("PostgreSQL + RLS + triggers")]
        STO["Storage (evidencia)"]
        EF["Edge Functions"]
    end

    subgraph Externos
        TW["Twilio (WhatsApp)"]
        RS["Resend (Email)"]
        MB["Mapbox"]
    end

    OPS & CLI & DRV --> AUTH
    OPS & CLI & DRV -->|lecturas/escrituras simples| DB
    OPS & CLI & DRV -->|subir archivos| STO
    OPS & CLI & DRV -->|acciones con efectos| EF
    EF --> DB
    EF --> TW
    EF --> RS
    DRV & OPS & CLI -->|render mapa| MB
```

## Responsabilidad de cada capa

### Frontend (Next.js App Router)
- Una sola aplicación responsive que sirve a los tres roles, diferenciada por permisos y layout.
- Rutas protegidas por middleware según el rol (ver `AUTH_AND_ROLES.md`).
- Lecturas y escrituras simples directo contra Supabase usando el cliente con la sesión del usuario (RLS protege los datos).
- Acciones de negocio (cambiar estado de viaje, disparar avisos, despachar de bodega) van por Edge Functions.
- Las vistas del conductor están optimizadas para móvil (captura de cámara, subida de archivos).

### Edge Functions (Deno/TypeScript)
Se usan para lógica que **no debe** vivir en el cliente:
- Transiciones de la máquina de estados del viaje (validación + registro de evento).
- Envío de notificaciones (WhatsApp/email) y manejo de reintentos.
- Generación y revocación de enlaces de evidencia.
- Lógica de bodega (despacho, evaluación de alertas de permanencia).
- Cualquier operación que requiera la `service_role` key o llamadas a terceros con secretos.

### Base de datos (PostgreSQL)
- Fuente de verdad del dominio.
- **RLS** aplica la autorización por rol y por cliente en cada fila.
- **Triggers y funciones** aplican invariantes: no saltar estados, exigir evidencia mínima, idempotencia, inmutabilidad de eventos y evidencia.
- Tablas de eventos (`trip_events`, `evidence`, `warehouse_entry_events`) son **append-only**.

### Storage
- Buckets privados para la evidencia (fotos, video, documentos firmados).
- Subida directa desde el navegador usando URLs/credenciales con alcance limitado.
- El acceso de lectura se controla por políticas; el enlace público de evidencia se resuelve vía Edge Function/firma temporal, nunca exponiendo el bucket.

## Flujo de una acción típica (cambio de estado de viaje)

```mermaid
sequenceDiagram
    participant U as Conductor (navegador)
    participant EF as Edge Function
    participant DB as Postgres (RLS + triggers)
    participant N as Notificaciones (Twilio/Resend)

    U->>EF: POST /trip-transition {trip_id, to: "en_transito"}
    EF->>DB: valida transición + evidencia mínima
    DB-->>EF: OK (o error de regla)
    EF->>DB: inserta trip_event (append-only)
    EF->>N: encola aviso de salida (si corresponde)
    EF-->>U: nuevo estado del viaje
```

## Multi-cliente (tenancy ligero)

El MVP opera para **un cliente** (el que contrata, p. ej. Besalco), pero el modelo separa datos por `client_id` desde el inicio para no rehacer trabajo si se incorporan más clientes. Un usuario con rol `cliente` solo ve datos de su `client_id`. Esto se implementa con RLS, no en el frontend.

## Qué queda fuera (y por qué)

- **GPS real**: en el MVP la posición se registra manualmente o con datos de ejemplo. La capa de posición está desacoplada para reemplazar la fuente por un proveedor GPS en el producto completo. Ver `MAP.md`.
- **App nativa Android / Google Play**: el conductor usa el navegador móvil (PWA responsive). Evita la dependencia de la tienda y el plazo asociado.
- **SaaS multiempresa, vencimientos de documentos, retención legal formal, MFA**: fase posterior.

## Entornos

- **Local**: Supabase CLI (`supabase start`) + `pnpm dev`.
- **Producción (demo)**: proyecto Supabase gestionado + Vercel. Ver `ENVIRONMENT.md`.
