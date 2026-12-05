# Mapa y seguimiento — LogiTrack MVP

Cubre la épica **E9 (Mapa y seguimiento)**.

## Alcance en el MVP

- El mapa muestra la ubicación del viaje con **Mapbox**.
- **No hay integración GPS real**: la posición se actualiza **manualmente** por Operaciones o se usa con **datos de ejemplo** para la demo.
- La capa de datos de posición (`trip_positions`) está **desacoplada** para que, en el producto completo, la fuente se reemplace por un proveedor GPS sin rehacer la UI.

## Componente de mapa

- Integrar Mapbox GL con `NEXT_PUBLIC_MAPBOX_TOKEN`.
- Componente reutilizable que recibe: origen, destino y última posición conocida.
- Marcadores: origen, destino, última posición; opcionalmente una línea del recorrido con las posiciones registradas.

## Fuente de posición

- Tabla `trip_positions` (lat, lng, recorded_at, source).
- En el MVP, `source = 'manual'` (Operaciones actualiza) o `'seed'` (datos demo).
- La UI consume siempre la "última posición" desde esta tabla; el origen de los datos es transparente para la vista.

## Visibilidad por rol

| Rol | Qué ve en el mapa |
|---|---|
| operaciones | Todos los viajes / camiones |
| cliente | Solo sus viajes **en tránsito** |
| conductor | — (no usa mapa en el MVP) |
| enlace público de evidencia | **No** muestra ubicación |

La visibilidad se respalda con RLS sobre `trip_positions` / `trips` (el cliente solo accede a posiciones de sus viajes en tránsito).

## Nota para agentes

Mantener un único punto de obtención de "última posición" y "recorrido" (p. ej. un hook o una función de datos). Cuando llegue el GPS real, solo cambia el productor de filas de `trip_positions`; el consumidor no debería cambiar.
