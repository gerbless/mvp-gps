## Context

Operaciones lee hoy `trips` en `/ops/trips`. `trip_events` (estado anterior y nuevo, actor, origen, `reason` desde MVP-38, hora) y `evidence` (etapa, tipo, ruta, hora) existen y sus políticas de lectura para Operaciones también (`trip_events_ops_select`, `evidence_ops_select`, `evidence_ops_read` sobre el bucket privado). Perfiles: `profiles_ops_select`. No hay evidencia cargada todavía: la subida es de E7.

## Decisions

- **Sin migración.** Todo es lectura bajo las políticas actuales; el aislamiento por rol sigue en la base y la página solo es comodidad (`requireRole("operaciones")`).
- **Lecturas separadas, una por tema**: `findTrip(id)` (cabecera, con el nombre del conductor y la placa), `listTripEvents(tripId)` (con `actor:profiles(full_name)`, orden `created_at` y luego `id` para un desempate estable) y `listTripEvidence(tripId)`. Una lectura fallida es `null` y no se confunde con «sin datos»; `findTrip` distingue `undefined` (no existe, 404) de `null` (falló).
- **Un fallo en eventos o evidencia no tapa el resto**: la cabecera sigue visible y la sección dice que no pudo leerse.
- **Hora de Santiago** con `formatSantiago`; la base sigue en UTC.
- **URLs firmadas en el servidor**: `createSignedUrls` de Storage con la sesión de Operaciones (cubierta por `evidence_ops_read`), 10 minutos, solo para las filas de `evidence` del viaje. Se generan al pintar la página, no se guardan y no pasan por el cliente más que como enlace. Si no se puede firmar un archivo, ese archivo dice «no disponible» y los demás siguen.
- **Etapas y tipos con etiquetas en español** (`salida`, `llegada`, `entrega`…; foto, video, documento) en un módulo propio con test, como `tripStatusLabel`.
- **El listado solo suma el enlace** al detalle; no cambia sus columnas ni su lectura.

## Risks / Trade-offs

- La URL firmada da acceso a un archivo privado a quien la tenga hasta que expira. Se acota con vida corta, creación solo en el servidor tras el rol y sin registrarla en logs.
- Sin evidencia real aún, el acceso a archivos se prueba con filas y objetos de prueba; la verificación con fotos reales llega con E7.
- Un viaje con muchos eventos o archivos se muestra completo hasta un tope de 200 eventos y 200 archivos, y la pantalla avisa si hay más: el MVP tiene pocos por viaje.
