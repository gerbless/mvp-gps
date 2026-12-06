# trip-integrity Specification

## Purpose
TBD - created by archiving change harden-trip-rules. Update Purpose after archive.
## Requirements
### Requirement: Un viaje nace pendiente
Cuando lo crea un rol de la API (Operaciones con su sesión o el servidor), un viaje SHALL nacer en estado `pendiente`.

#### Scenario: Viaje nuevo en un estado avanzado
- **WHEN** Operaciones o el servidor insertan un viaje en `en_transito`, `entregado` o cualquier estado que no sea `pendiente`
- **THEN** la base lo rechaza

#### Scenario: Viaje nuevo pendiente
- **WHEN** Operaciones o el servidor insertan un viaje `pendiente`
- **THEN** se acepta

#### Scenario: Datos de prueba y migraciones
- **WHEN** el dueño de la base (SQL directo) inserta un viaje en otro estado
- **THEN** se acepta

### Requirement: No se salta un estado
Un viaje SHALL pasar por la secuencia definida en `TRIP_LIFECYCLE.md`, sin saltos ni retrocesos.

#### Scenario: Salto al actualizar
- **WHEN** se intenta pasar un viaje `pendiente` a `en_transito`, o `asignado` a `en_origen`
- **THEN** la base lo rechaza

#### Scenario: Reintento de una transición ya hecha
- **WHEN** se repite la actualización al estado en que el viaje ya está
- **THEN** no falla, no cambia nada y no se registra un evento nuevo

### Requirement: Un reintento no duplica el viaje
Un viaje SHALL poder llevar una clave de creación opcional y única, que no cambia después.

#### Scenario: Mismo intento repetido
- **WHEN** se inserta un segundo viaje con la misma clave de creación
- **THEN** la base lo rechaza por la clave repetida

#### Scenario: Viajes sin clave
- **WHEN** se insertan varios viajes de la misma solicitud sin clave de creación
- **THEN** se aceptan todos

#### Scenario: Clave en blanco
- **WHEN** se inserta un viaje con una clave de creación sin texto
- **THEN** la base lo rechaza

#### Scenario: Cambiar la clave
- **WHEN** se actualiza la clave de creación de un viaje que ya la tiene
- **THEN** la base lo rechaza

#### Scenario: Poner la clave a un viaje sin ella
- **WHEN** se fija la clave de creación de un viaje que no la tenía
- **THEN** se acepta

