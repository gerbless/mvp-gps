# Guía para agentes de IA — LogiTrack MVP

Este documento explica cómo un agente debe trabajar sobre este repositorio y cómo se relaciona con las épicas y tareas en Jira (proyecto **gps-mvp**, clave `MVP`).

## Antes de tomar una tarea

1. Lee el `README.md` y los documentos de `logitrack_docs/docs/` relevantes a la épica de la tarea (ver mapa abajo).
2. Respeta el **orden de dependencias**: E1 es base; E3 (datos/RLS) alimenta casi todo; E11 va al final.
3. Revisa los **criterios de aceptación** del ticket en Jira y tradúcelos en una Definition of Done (ver `logitrack_docs/docs/CONVENTIONS.md`).

## Mapa épicas de Jira ↔ documentación

| Épica (Jira) | Documento principal |
|---|---|
| E1 · Infraestructura y proyecto base (MVP-1) | `./logitrack_docs/docs/ENVIRONMENT.md`, `./logitrack_docs/docs/CONVENTIONS.md` |
| E2 · Autenticación, usuarios y roles (MVP-2) | `./logitrack_docs/docs/AUTH_AND_ROLES.md` |
| E3 · Modelo de datos y RLS (MVP-3) | `./logitrack_docs/docs/DATA_MODEL.md`, `./logitrack_docs/docs/AUTH_AND_ROLES.md` |
| E4 · Maestros (MVP-4) | `./logitrack_docs/docs/DATA_MODEL.md` |
| E5 · Solicitudes (MVP-5) | `./logitrack_docs/docs/TRIP_LIFECYCLE.md` |
| E6 · Viajes y máquina de estados (MVP-6) | `./logitrack_docs/docs/TRIP_LIFECYCLE.md` |
| E7 · App del conductor y evidencia (MVP-7) | `./logitrack_docs/docs/EVIDENCE_AND_STORAGE.md` |
| E8 · Notificaciones y enlaces (MVP-8) | `./logitrack_docs/docs/NOTIFICATIONS.md` |
| E9 · Mapa y seguimiento (MVP-9) | `./logitrack_docs/docs/MAP.md` |
| E10 · Bodega (MVP-10) | `./logitrack_docs/docs/WAREHOUSE.md` |
| E11 · Demo, QA y despliegue (MVP-11) | `README.md`, `./logitrack_docs/docs/CONVENTIONS.md`, todos |

## Flujo de trabajo por tarea

1. Crear rama `feat/MVP-<n>-...`.
2. Implementar siguiendo el documento de arquitectura correspondiente.
3. Si tocas el esquema: agregar migración + RLS + (si aplica) trigger/función. Toda tabla nueva decide su RLS, permisos y políticas según el dato que guarda y quién lo usa (ver «Tablas nuevas» en `./logitrack_docs/docs/AUTH_AND_ROLES.md`) y suma sus casos a `supabase/tests/rls_isolation_test.sql`.
4. Si es una acción con efectos o reglas: implementarla en una **Edge Function**, no en el cliente.
5. Añadir/actualizar pruebas de las reglas críticas.
6. Verificar `supabase db reset` y las verificaciones del CI (`lint`, `format:check`, `typecheck`, `test`, `build`).
7. Abrir PR enlazando el ticket; mover el ticket en Jira.

## Principios que no se negocian

- **Servidor como autoridad**: reglas de negocio en Edge Functions + triggers + RLS. El frontend no es la barrera de seguridad.
- **Aislamiento por rol y cliente** vía RLS en toda tabla de negocio.
- **Evidencia y eventos inmutables** (append-only); correcciones agregan filas nuevas.
- **Idempotencia** en transiciones, subidas y notificaciones.
- **Secretos solo server-side**; nada sensible en variables `NEXT_PUBLIC_`.
- **UTC en la base**, presentación en America/Santiago.

## Supuestos y decisiones

- Si un ticket deja algo ambiguo (p. ej. umbral de bodega, identificación del tercero), tomar un valor por defecto razonable, dejarlo **configurable** donde tenga sentido, y **documentar el supuesto en el PR**.
- No ampliar el alcance del MVP (nada de GPS real, app nativa, SaaS multiempresa, MFA): eso es producto completo.

## Contexto de negocio (resumen)

- Cliente que motiva el proyecto: **Besalco** (empresa constructora que pide modernizar la operación de transporte).
- El MVP es un **prototipo para ganar una licitación**: priorizar que el recorrido completo funcione de forma estable y se vea bien en la demo.
- Alcance del MVP: 3 roles con cuenta, flujo completo de solicitud→viaje→evidencia→cierre, bodega, notificaciones WhatsApp+email, mapa con marcador. GPS real y app nativa quedan para el producto completo.
