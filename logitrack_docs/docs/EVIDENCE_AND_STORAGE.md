# Evidencia y Storage — LogiTrack MVP

Cubre la épica **E7 (App del conductor y captura de evidencia)** y la parte de Storage de E1/E3.

## Objetivo

Capturar fotos y video íntegros y atribuibles de cada salida y entrega, desde el navegador del teléfono del conductor, y guardarlos de forma inmutable.

## Momentos y evidencia mínima

| Momento (stage) | Evidencia mínima |
|---|---|
| `salida` | Fotos (frontal, trasera, ambos costados), guía de despacho, video 360° (≤90 s) |
| `llegada` | Foto de la carga antes de descargar; fotos/video de daños si los hay |
| `entrega` | Foto o escaneo del documento físico firmado + **nombre de quien firma** |
| `ruta` | Reporte de novedad con foto (opcional) |

- La **evidencia mínima de salida** es requisito para pasar a `en_transito`. La base la comprueba con `departure_evidence_complete(trip_id)`: al menos **4 fotos, 1 documento (guía de despacho) y 1 video** de la etapa `salida`. Distinguir qué lado muestra cada foto exige un dato que la evidencia aún no guarda; se agrega en E7 y se cambia el umbral en esa sola función.
- La **evidencia de entrega** (documento + firmante) es requisito para `entregado`, salvo excepción autorizada.

## Captura en el navegador

- Fotos: captura con la cámara en el momento (`<input type="file" accept="image/*" capture="environment">` o `getUserMedia`), **sin elegir de la galería**.
- Video: `getUserMedia` + `MediaRecorder`, límite 90 s, orientado a 720p. Controlar duración y tamaño.
- Las vistas del conductor son móviles; mostrar estado de cada archivo: `pendiente → subiendo → confirmado`, con reintento ante fallo.

## Flujo de subida

```mermaid
sequenceDiagram
    participant D as Conductor (navegador)
    participant ST as Supabase Storage
    participant DB as Postgres

    D->>ST: sube archivo a bucket privado (ruta por viaje)
    ST-->>D: ok (path)
    D->>DB: inserta fila en evidence (trip_id, stage, kind, storage_path, [signer_name])
    Note over DB: trigger valida que el viaje pertenece al conductor<br/>y marca evidencia mínima cuando se completa
```

- Ruta sugerida en el bucket: `evidence/{trip_id}/{stage}/{uuid}.{ext}`.
- Registrar en `evidence`: autor, viaje, stage, kind, hora del servidor. (La hora del teléfono puede guardarse como dato auxiliar si se desea.)
- **Inmutable**: sin update/delete por usuarios. Una corrección agrega una fila nueva.

## Buckets de Storage

- Bucket `evidence` **privado** (sin acceso público).
- Políticas RLS de Storage:
  - El conductor puede subir a rutas de sus viajes.
  - Operaciones puede leer todo.
  - El cliente puede leer la evidencia de sus viajes.
  - El detalle del viaje de Operaciones (MVP-40) abre cada archivo con una URL firmada de 10 minutos (`createSignedUrls`), creada en el servidor con la sesión de Operaciones; la ruta del archivo no llega a la pantalla, solo el enlace. Un archivo que no se puede firmar se muestra como «no disponible».
  - El acceso público (enlace de evidencia) **no** se da por el bucket, sino vía Edge Function con URL firmada temporal. Ver `NOTIFICATIONS.md`.

## Integridad

- Validar tipo y tamaño de archivo antes de aceptar.
- Opcional (recomendado, production-grade): calcular un hash del archivo y guardarlo para detectar alteraciones.
- No exponer el bucket; servir siempre por URL firmada de corta duración o por el resolvedor del enlace de evidencia.

## Robustez de subida

- Reintentar la subida ante fallo de red.
- No perder evidencia si la subida se interrumpe: reflejar el estado por archivo y permitir reintento.
- Idempotencia: subir el mismo archivo dos veces no debe duplicar la fila de `evidence`. La base lo respalda: `storage_path` es único, así que usa una ruta estable por archivo y trata el rechazo por ruta repetida como "ya subido".
- La base fija la fecha de la evidencia al insertarla, exige una ruta con texto y acepta `signer_name` solo en el documento de la etapa de entrega.

## Criterios de aceptación clave (de Jira)

- No se puede editar ni borrar evidencia desde la aplicación.
- No se marca `en_transito` sin evidencia mínima de salida (salvo excepción).
- No se marca `entregado` sin foto del documento y nombre del firmante (salvo excepción).
- El estado de subida de cada archivo es visible para el conductor.
