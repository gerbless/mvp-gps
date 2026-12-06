## Why

MVP-26 pide las migraciones de evidencia, enlaces y notificaciones. Las tablas ya existen: la evidencia está ligada al viaje y es de solo inserción, los enlaces guardan el hash del token y su vigencia, y los intentos de envío son inmutables. Una auditoría contra los criterios del ticket encuentra que la base todavía acepta datos que los vuelven débiles:

- **Evidencia:** el conductor inserta directo por la API y puede escribir la fecha que quiera. La ruta del archivo puede quedar vacía o repetirse en otro viaje, y el nombre del firmante se acepta en cualquier tipo de archivo.
- **Enlaces:** la base acepta cualquier texto como hash y cualquier vigencia, y un `UPDATE` de Operaciones puede quitar una revocación, alargar la vigencia o cambiar el hash y el viaje.
- **Notificaciones:** el estado no tiene relación con los intentos. Una notificación enviada puede volver a pendiente, se puede registrar otro intento sobre una ya enviada (un doble envío), un intento fallido no necesita su error y los campos de identidad se pueden editar.

## What Changes

Una migración nueva, sin modificar las ya aplicadas.

Evidencia:
- La fecha de cada evidencia la pone el servidor.
- La ruta del archivo debe tener texto y no puede repetirse.
- El nombre del firmante solo se acepta en el documento de entrega y con texto.

Enlaces de evidencia:
- El hash del token debe tener forma de SHA-256 (64 caracteres hexadecimales) y la vigencia debe ser posterior a la creación.
- Una vez creado, un enlace solo se puede revocar, una sola vez y con la fecha del servidor. No se borra.

Notificaciones:
- **BREAKING** (solo en la base): el estado de una notificación lo calcula la base a partir de sus intentos. Un intento enviado la deja enviada y uno fallido la deja fallida; nadie cambia el estado a mano.
- `enviado` es terminal: la base rechaza otro intento sobre una notificación ya enviada, también si dos llegan a la vez.
- Un intento solo puede ser enviado o fallido, uno fallido exige el error, y su fecha la pone el servidor.
- Una notificación nace pendiente, no se edita ni se borra, necesita destinatario y clave de deduplicación con texto, y necesita viaje salvo la alerta de bodega.

Además, pruebas SQL y de concurrencia y actualización de la documentación.

Fuera de alcance: permisos y RLS (MVP-28), Edge Functions de evidencia, enlaces y envío (E7 y E8), generación del token y vigencia máxima (configurables en la función que los crea), pantallas y pruebas SQL en CI (MVP-72).

## Capabilities

### New Capabilities
- `evidence-integrity`: datos válidos de la evidencia, con fecha del servidor.
- `evidence-links`: forma, vigencia y revocación de los enlaces de evidencia.
- `notification-delivery`: estado de las notificaciones calculado desde sus intentos, sin doble envío.

### Modified Capabilities
Ninguna.

## Impact

- Nueva migración en `supabase/migrations/`, pruebas en `supabase/tests/` y ajuste de las pruebas existentes cuyos datos no cumplan las reglas.
- `logitrack_docs/docs/DATA_MODEL.md`, `EVIDENCE_AND_STORAGE.md` y `NOTIFICATIONS.md`.
- Sin cambios en la aplicación ni en las Edge Functions: hoy nada escribe estas tablas.
- Cuando existan, las Edge Functions de envío (E8) registrarán intentos y no actualizarán el estado de la notificación.
- La aplicación en `logitrack-mvp` requiere autorización aparte; antes se cuentan y revisan las filas existentes.
