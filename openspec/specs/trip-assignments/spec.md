# trip-assignments Specification

## Purpose
TBD - created by archiving change harden-requests-and-trips. Update Purpose after archive.
## Requirements
### Requirement: Historial de asignaciones del viaje
Cada asignación de conductor y vehículo a un viaje SHALL quedar registrada con quién la hizo, desde cuándo y hasta cuándo estuvo vigente.

#### Scenario: Asignar un viaje
- **WHEN** un viaje pendiente pasa a asignado con un conductor y un vehículo
- **THEN** queda una asignación abierta con ese conductor y ese vehículo

#### Scenario: Reasignar antes de aceptar
- **WHEN** se cambia el conductor o el vehículo de un viaje asignado
- **THEN** la asignación anterior queda cerrada y se abre una nueva

#### Scenario: Volver a pendiente
- **WHEN** un viaje asignado vuelve a pendiente
- **THEN** su asignación abierta queda cerrada

#### Scenario: Fin del viaje
- **WHEN** un viaje llega a entregado, no entregado o cancelado
- **THEN** su asignación abierta queda cerrada

#### Scenario: Viaje rechazado
- **WHEN** se crea un viaje rechazado con conductor y vehículo
- **THEN** no tiene ninguna asignación

### Requirement: Una asignación abierta por viaje
Un viaje SHALL tener como máximo una asignación abierta.

#### Scenario: Segunda asignación abierta
- **WHEN** se intenta abrir una asignación mientras el viaje tiene otra abierta
- **THEN** la base lo rechaza

### Requirement: Asignaciones solo escritas por la base
Las asignaciones SHALL ser mantenidas por la base: nadie las crea, edita ni borra directamente.

#### Scenario: Datos inventados por quien inserta
- **WHEN** se inserta a mano una asignación con otro autor, otra fecha o ya cerrada
- **THEN** la base fija autor y fecha, o rechaza la fila

#### Scenario: Modificar o borrar
- **WHEN** se intenta borrar una asignación o modificar una cerrada
- **THEN** la base lo rechaza

#### Scenario: Cuenta con historial
- **WHEN** se intenta borrar la cuenta de quien hizo una asignación
- **THEN** la base lo rechaza; la cuenta se puede desactivar

