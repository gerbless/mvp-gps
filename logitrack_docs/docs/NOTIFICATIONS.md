# Notificaciones y enlaces de evidencia — LogiTrack MVP

Cubre la épica **E8 (Notificaciones y enlaces de evidencia)**.

## Canales

- **WhatsApp** vía **Twilio** (WhatsApp Business Platform).
- **Email** vía **Resend** (canal complementario / respaldo).

Ambos se envían desde **Edge Functions**, nunca desde el cliente (los secretos viven en el servidor).

## Avisos por hito

| Aviso | Se dispara cuando | Destinatarios | Contenido |
|---|---|---|---|
| Salida | La evidencia de salida terminó de subir | Contactos de aviso de la solicitud | Código, patente, origen, destino, hora de salida, enlace a evidencia |
| Llegada | El conductor registra llegada a destino (no espera subida) | Responsables (origen y destino) + alerta web a Operaciones | Código, patente, destino, hora de llegada |
| Entrega | Viaje `entregado` (evidencia de llegada + documento subidos) | Contactos de aviso de la solicitud | Código, hora de llegada, enlace a la evidencia |
| Bodega (permanencia) | Una carga supera el umbral de días en bodega | Dueño de la carga (WhatsApp o email) + alerta web a Operaciones | Identificación de la carga, días en bodega |

Regla: el **evento de negocio se persiste antes de notificar**; un fallo del proveedor **no** revierte el viaje.

## WhatsApp: plantillas (importante)

Los mensajes **iniciados por el negocio** (que es el caso de todos estos avisos) **requieren una plantilla aprobada por Meta**. No se puede enviar texto libre fuera de la ventana de 24 h iniciada por el usuario.

- Las plantillas admiten **variables dinámicas** (`{{1}}`, `{{2}}`, …) que se rellenan al enviar: código, patente, origen, destino, hora, enlace. Lo único fijo es la estructura del texto, aprobada una vez.
- Mientras se aprueban las plantillas, usar el **sandbox de Twilio** para desarrollo (solo a números que se unan al sandbox).
- Iniciar el trámite de verificación de número + plantillas en la semana 1 (es el único paso con plazo fuera de control).

Ejemplo de plantilla (salida):

```
Tu viaje {{1}} salió de {{2}} con destino a {{3}} a las {{4}}.
Ver evidencia: {{5}}
```

## Idempotencia y reintentos

- Cada notificación tiene una `dedupe_key` (p. ej. `trip_id:evento:canal`) única: un reintento no crea un mensaje nuevo.
- Registrar cada intento en `notification_attempts` (status + error). Es lo único que escribe la función de envío: la base actualiza `notifications.status` con cada intento, y la función no lo edita.
- Un intento es `enviado` o `fallido`, y uno fallido trae el error. Una notificación `enviado` no admite más intentos, así que un reintento nunca duplica el mensaje, tampoco si dos llegan a la vez.
- Reintentar automáticamente ante fallo del proveedor.
- Operaciones debe poder **ver qué avisos fallaron**.

```mermaid
sequenceDiagram
    participant T as Transición de viaje (Edge Function)
    participant DB as Postgres
    participant Q as Envío (Edge Function)
    participant P as Twilio / Resend

    T->>DB: persiste evento + crea notification (dedupe_key)
    T->>Q: dispara envío
    Q->>P: enviar (plantilla/email)
    P-->>Q: ok / error
    Q->>DB: registra notification_attempt + actualiza status
    Note over Q: si error → reintento; Operaciones ve los fallidos
```

## Enlace público de evidencia

Permite ver la evidencia de un viaje sin iniciar sesión.

- Token **no adivinable**; en la base se guarda solo su **hash** (`evidence_links.token_hash`), un SHA-256 en hexadecimal minúscula de 64 caracteres. La base rechaza cualquier otro valor; generar el token y calcular el hash es trabajo de la función que crea el enlace.
- Un enlace solo se puede **revocar**, una vez; no se alarga su vigencia ni se cambia su hash o su viaje.
- Solo lectura, limitado a **un viaje**, **sin** datos personales del conductor y **sin** ubicación.
- **Vigencia** configurable (p. ej. 90 días) y **revocable** por Operaciones; se puede generar uno nuevo.
- Registrar accesos en `link_accesses` (lo hace `resolve_evidence_link`).
- Se resuelve con una Edge Function que calcula el SHA-256 del token y llama a `resolve_evidence_link(hash)` con el rol de servicio; los archivos se sirven por URL firmada temporal (la Edge Function pública es de E8).
- `resolve_evidence_link` (`security definer`, ejecutable solo por `service_role`) devuelve el código del viaje y su evidencia (identificador, etapa, tipo, ruta y fecha, de más antigua a más reciente). No devuelve conductor, vehículo, firmante, ubicación, cliente, autor ni hash de archivo.
- Un enlace inexistente, vencido o revocado devuelve lo mismo (nada) y no registra acceso; la vigencia se mide con el reloj, no con el inicio de la transacción. Cada resolución válida registra un acceso en `link_accesses`, también si el viaje aún no tiene evidencia.
- No limita el uso: el control de abuso (límite de consultas por enlace o por origen) queda para la Edge Function.

Riesgo aceptado: un enlace reenviado puede llegar a terceros; por eso no incluye datos personales ni ubicación, y es revocable.

## Email (Resend)

- Mismo disparo que WhatsApp, en los mismos hitos.
- Para el demo basta el dominio de pruebas de Resend; para el piloto, verificar dominio propio (SPF/DKIM) para entregabilidad.

## Criterios de aceptación clave (de Jira)

- Salida y entrega no se envían antes de completar la subida; llegada sale al registrarse; un fallo queda visible.
- El enlace abre sin usuario; vencido o revocado no entrega archivos.
- Un reintento no duplica mensajes.
