## Why

Hoy cada pantalla comprueba el acceso por su cuenta y todas las personas ven la misma portada. LogiTrack necesita un área por rol, con su propia navegación, antes de construir las pantallas de negocio (MVP-21).

## What Changes

- Tres áreas: `/ops`, `/cliente` y `/conductor`, cada una con su inicio y su navegación.
- Una guarda de servidor compartida: sin sesión lleva a `/login`; con otro rol, sin perfil o desactivada, saca del área.
- La portada `/` lleva a cada persona con perfil activo a su área, conservando los avisos pendientes.
- El enlace al alta de usuarios pasa de la portada a la navegación de Operaciones.
- La pantalla de alta usa la guarda compartida.

Fuera de alcance: `proxy.ts` y renovación de sesión (MVP-23); vista de perfil (MVP-22); pantallas de negocio y sus enlaces de navegación.

## Capabilities

### New Capabilities
- `role-navigation`: acceso a cada área según el rol y navegación propia de cada una.

### Modified Capabilities
- `user-onboarding`: el enlace al alta se ofrece en la navegación de Operaciones en lugar de la portada.

## Impact

- Código: `app/page.tsx`, `app/ops/`, `app/cliente/`, `app/conductor/`, un módulo de guarda en `lib/auth/` y un componente de navegación.
- Base de datos y funciones: sin cambios.
- Documentación: `AUTH_AND_ROLES.md`.
