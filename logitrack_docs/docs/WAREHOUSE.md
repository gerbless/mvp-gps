# Módulo de bodega — LogiTrack MVP

Cubre la épica **E10 (Bodega)**.

## Descripción

La bodega de la empresa actúa como punto intermedio entre el origen de una carga y su destino final. Una carga ingresa de dos formas y luego se despacha con un nuevo viaje.

```mermaid
flowchart LR
    A[Viaje con destino = bodega] -->|entregado en bodega| C[Stock en bodega]
    B[Ingreso directo de tercero] -->|registro manual| C
    C -->|nueva solicitud / viaje| D[Despacho a destino final]
```

## Formas de ingreso

1. **Desde un viaje** (`source = viaje`): el destino de una solicitud es la bodega. Al entregarse, la carga queda como stock. El `warehouse_entry` referencia el `trip_id`.
2. **Ingreso directo de tercero** (`source = tercero`): una persona/empresa externa trae mercancía sin viaje previo. Operaciones la registra manualmente con el dueño de la carga (nombre y datos), fecha y estado.

Desde cualquiera de los dos, Operaciones puede **despachar**: crear una nueva solicitud/viaje hacia el destino final (`warehouse_dispatches` liga la carga al viaje de salida).

## Estados de una carga en bodega

`en_stock → despachado` (o `resuelto` si se cierra por otra vía). Los dos son finales: una carga despachada o resuelta no vuelve a stock.

- El ingreso nace `en_stock`, con la fecha del servidor (no hay ingreso con fecha retroactiva).
- Un ingreso desde viaje solo se acepta si el viaje está `entregado` o `cerrado`, y un viaje ingresa una sola vez.
- Operaciones marca `resuelto` a mano. `despachado` lo pone la base al crear el despacho: una carga se despacha una sola vez, solo desde `en_stock` y hacia un viaje distinto del de origen y que no esté `cancelado` ni `rechazado`. Si el viaje de salida se cancela después, el despacho se conserva y Operaciones decide qué hacer con la carga. No hay entregas parciales.
- La base registra sola los eventos `ingreso`, `despachado` y `resuelto`. La función de alertas (E10) solo inserta eventos `alerta`, y únicamente sobre cargas en stock.
- Un ingreso no se borra, y su origen, su viaje y sus fechas no cambian; el dueño, el RUT, la descripción y el umbral sí se corrigen.

## Alerta de permanencia

- Al ingresar, se registra `entered_at`.
- `threshold_days` (configurable por empresa, por defecto 7) define la permanencia máxima.
- Cuando una carga supera el umbral sin despacharse:
  - Aviso al **dueño de la carga**: por WhatsApp si tiene teléfono, o por email.
  - Alerta en la web a **Operaciones**.
- La alerta se **repite periódicamente** hasta que la carga sale o se marca resuelta.
- Implementación: una Edge Function programada (cron) evalúa las cargas en stock y dispara notificaciones (ver `NOTIFICATIONS.md`, evento `bodega_alerta`). El umbral puede diferir por tipo de carga (por validar).

## Listado de stock

Vista para Operaciones con: carga/descripción, dueño, origen (viaje o tercero), fecha de ingreso, **días en bodega**, estado. Distingue visualmente `en_stock` normal vs. `en alerta`.

## Reglas de negocio

| ID | Regla |
|---|---|
| RB-20 | Si una carga supera los días configurados, se notifica al dueño y a Operaciones. |
| RB-21 | Un tercero puede ingresar mercancía sin viaje previo; la empresa la despacha después. |
| RB-22 | Todo ingreso (desde viaje o de tercero) queda registrado con fecha, origen, dueño y estado. |

## Preguntas abiertas (heredadas de la especificación)

- ¿Cómo se identifica al tercero que ingresa mercancía? ¿Solo nombre, o también RUT y empresa?
- ¿Umbral de permanencia por defecto y frecuencia de repetición de la alerta?
- ¿Se registra evidencia fotográfica al ingresar a bodega (igual que en un viaje)?

> Para el MVP, tomar valores por defecto razonables (umbral 7 días, identificar al tercero con nombre + RUT) y dejar el umbral configurable. Documentar cualquier supuesto en el PR.
