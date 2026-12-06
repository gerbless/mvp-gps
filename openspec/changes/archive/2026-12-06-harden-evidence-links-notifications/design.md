## Context

Las tablas están en `20261204213804_evidence_links_notifications.sql`; la inmutabilidad de evidencia, accesos e intentos, en `20261204213807_functions_and_triggers.sql`; y las políticas, en `20261204213808_rls_policies.sql`. El conductor inserta evidencia con una política (`created_by = auth.uid()`), Operaciones gestiona los enlaces con una política `for all`, y las notificaciones y sus intentos las escribe el rol de servicio. Los permisos de las tablas y las políticas se revisan en MVP-28.

## Goals / Non-Goals

**Goals:** que la base rechace evidencia, enlaces y notificaciones incoherentes y que el estado de una notificación sea siempre el de sus intentos.

**Non-Goals:** permisos y RLS, Edge Functions, generación del token, vigencia máxima y pantallas.

## Decisions

- Un trigger previo a la inserción en `evidence` fija `created_at` con la hora del servidor, así que el conductor no puede fechar su propia evidencia. Se agregan `check` para la ruta con texto y para el firmante, y un índice único sobre `storage_path`.
- El firmante solo es válido si la evidencia es un documento de la etapa `entrega` y trae texto; en cualquier otro caso debe ser nulo. Eso coincide con la regla que ya exige la máquina de estados para marcar un viaje entregado.
- En `evidence_links`, un `check` exige que `token_hash` sea una cadena de 64 hexadecimales en minúscula (un SHA-256), y otro que `expires_at` sea posterior a `created_at`. Un trigger fija `created_at` al insertar, rechaza `DELETE` y, en `UPDATE`, solo acepta pasar `revoked_at` de nulo a la hora del servidor, sin tocar otra columna. Una revocación no se deshace.
- En `notification_attempts`, un `check` limita `status` a `enviado` o `fallido` y exige `error` con texto cuando es `fallido`. Un trigger previo toma la notificación con `for update`, rechaza el intento si ya está `enviado` y fija `attempted_at`. Tomar la fila serializa dos intentos simultáneos, así que solo uno puede quedar como envío.
- Un trigger posterior al intento actualiza `notifications.status` con el estado del intento. Otro trigger previo en `notifications` solo acepta ese cambio (profundidad de trigger 2 o más) y rechaza cualquier otra edición, igual que en MVP-25. Los permisos y las políticas quedan como están.
- En `notifications`: nace `pendiente` y con fecha del servidor, `recipient` y `dedupe_key` con texto, y `trip_id` obligatorio salvo para `bodega_alerta`. No se borra: una notificación es parte del historial de envío.
- Una comprobación previa detiene la migración si hay filas que no cumplen las reglas, como en MVP-24 y MVP-25. Las filas existentes no se reescriben.
- Las migraciones aplicadas no se modifican: todo va en una migración nueva.

## Riesgos / Trade-offs

- La vigencia máxima de un enlace no se fija en la base: el documento propone 90 días como valor configurable y esa decisión es de la función que crea el enlace.
- Una evidencia o una ruta ya registrada no se corrige: si el archivo es otro, se agrega una fila nueva. Es el comportamiento actual, ahora explícito.
- Que el estado se calcule solo obliga a las futuras funciones de envío a registrar intentos y no a editar la notificación. Es el cambio de contrato de este trabajo.
- Un intento sobre una notificación fallida puede repetirse sin límite; el número de reintentos lo decide la función de envío.

## Migration Plan

Una migración nueva, aplicada primero en local y luego en `logitrack-mvp` con autorización, después de contar las filas existentes de estas tablas.
