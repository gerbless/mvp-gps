## Context

La máquina de estados vive en `validate_trip_transition` (`before update of status on trips`), con la matriz de transiciones y dos comprobaciones de evidencia (`en_transito` y `entregado`) que se omiten si `trip_has_exception(trip_id)` es verdadero. Los eventos los escribe `record_trip_event` y la asignación `sync_trip_assignment`. Los códigos de error propios van de `LT3xx`; el siguiente libre es `LT316`.

El servidor se reconoce por el rol de base de datos en uso (`current_setting('role')`), no por claims del token: así lo hace `trip_has_exception` desde MVP-19.

## Goals / Non-Goals

**Goals:** cerrar los cuatro huecos de la auditoría con el menor cambio posible, dejando que cada regla viva una sola vez y en la base.

**Non-Goals:** reglas de E5/E6 (incidencia para `no_entregado`, motivo al cancelar, máquina de solicitudes), distinguir qué lado muestra cada foto, reescribir la matriz de transiciones y la Edge Function de creación de viajes.

## Decisions

- **Nacer `pendiente`:** un trigger `before insert on trips` (`guard_trip_creation`) rechaza con `LT316` un estado distinto de `pendiente` cuando `current_setting('role')` es `authenticated`, `anon` o `service_role`. Con `postgres` o sin rol de API (migraciones, SQL Editor, datos de prueba) no restringe. Es la misma frontera que ya usa `trip_has_exception`. Alternativa descartada: exigirlo a todos; obligaría a reescribir ~15 insertos de prueba (muchos en `entregado` o `en_transito`) o a desactivar triggers en las pruebas.
- **Mínimo de salida:** función `departure_evidence_complete(p_trip_id)` (`stable`, sin `security definer`: la llama el trigger, que ya corre con los permisos de quien actualiza el viaje) que cuenta evidencia de la etapa `salida`: `foto >= 4`, `documento >= 1`, `video >= 1`. `validate_trip_transition` la usa en lugar de `exists (... stage = 'salida')`. Los umbrales viven solo ahí.
- **Excepciones:**
  - `trip_exceptions.rule` (`text not null`, `check in ('salida', 'entrega')`).
  - `trip_has_exception(uuid, text)` reemplaza a `trip_has_exception(uuid)`, mantiene sus permisos (ejecutable por `authenticated` y `service_role`, no por `anon`) y mira solo excepciones de esa regla. `validate_trip_transition` pasa `'salida'` y `'entrega'`.
  - Trigger `guard_trip_exception` (`before insert`): motivo con texto (`reason ~ '\S'`), `authorized_by` es un perfil activo de `operaciones` y, con rol de API, además igual a `auth.uid()` (una persona solo autoriza con su nombre); `created_at := clock_timestamp()`.
  - Trigger `prevent_mutation` en `update` y `delete` (ya existe para evidencia y eventos).
  - `revoke execute` de las funciones auxiliares a los roles de la API, como en MVP-27.
- **Precheck:** si existe alguna fila en `trip_exceptions` al migrar, se aborta con `LT316` y el mensaje explica que hay que decidir a mano qué regla libera cada una. En producción se espera 0.
- **`creation_key`:** `trips.creation_key text`, índice único parcial `where creation_key is not null`, `check (creation_key ~ '\S')`. `guard_trip_creation` se amplía a `before insert or update`: en `update` rechaza (`LT316`) cambiar la clave una vez fijada. Alternativa descartada: una restricción única por `request_id`; contradice RB-03 (una solicitud origina uno o más viajes).
- Las migraciones aplicadas no se modifican; todo va en una migración nueva (`20261206060000_trip_rules.sql`).

## Riesgos / Trade-offs

- La regla de nacimiento depende del rol de base de datos: quien use `postgres` (SQL Editor) puede insertar en cualquier estado. Es coherente con cómo se trata al servidor y se documenta.
- El mínimo de salida es por cantidad y no por tipo de foto; cuatro fotos del mismo lado pasan. Se endurece cuando E7 defina la captura.
- Cambiar la firma de `trip_has_exception` rompe a quien la llame con un argumento; hoy solo la llaman el trigger y las pruebas.
- Si en producción ya hay excepciones, la migración se detiene: es lo deseado, porque asignarles una regla por defecto liberaría reglas sin que nadie lo haya decidido.

## Migration Plan

Una migración nueva, aplicada primero en local y luego en `logitrack-mvp` con autorización, tras leer cuántas excepciones y viajes existen.
