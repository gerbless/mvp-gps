## Why

MVP-69 pide garantizar que toda cuenta tenga un perfil con rol. Criterio acordado: las invitaciones se envían solo desde la aplicación, nunca desde el panel de Supabase, y asignar un rol ahí es obligatorio.

Revisión después de MVP-20:

- El rol ya es obligatorio en el formulario, en `onboard-user` (422 sin crear cuenta) y en la base (`profiles.role not null`). `onboard-user` es el único código que invita y el autorregistro está desactivado.
- Queda un hueco reproducido en local: una cuenta sin perfil (invitada desde el panel, o por un alta interrumpida) no tiene permisos, pero el alta de ese email responde «ya existe» y no se puede corregir desde la aplicación.

## What Changes

- Al dar de alta un email cuya cuenta no tiene perfil, nunca fue activada, no está bloqueada y tiene más de 5 minutos, el sistema la reemplaza: la elimina y envía una invitación nueva con el rol elegido.
- Una cuenta sin perfil activada o bloqueada no se elimina: la pantalla informa que existe sin perfil y pide ayuda al equipo técnico.
- Se documenta que las invitaciones se envían solo desde la aplicación.
- Se comprueba en `logitrack-mvp`, con una consulta de solo lectura, que no queden cuentas sin perfil.

Fuera de alcance: impedir técnicamente que un administrador de Supabase invite desde el panel; reenviar invitaciones, editar o desactivar usuarios (MVP-70); asignar perfil a una cuenta ya activada.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `user-onboarding`: invitaciones solo desde la aplicación y recuperación de cuentas sin perfil.

## Impact

- Migración nueva (función solo para `service_role`) y redespliegue de `onboard-user`. Aplicarlos en el remoto requiere autorización aparte.
- Sin cambios en las cuentas que tienen perfil.
