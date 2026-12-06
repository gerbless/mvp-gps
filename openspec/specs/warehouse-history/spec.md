# warehouse-history Specification

## Purpose
TBD - created by archiving change harden-warehouse. Update Purpose after archive.
## Requirements
### Requirement: Eventos registrados por la base
La base SHALL registrar un evento de ingreso al crear un ingreso y un evento de despachado o de resuelto al cambiar su estado.

#### Scenario: Crear un ingreso
- **WHEN** se crea un ingreso
- **THEN** queda un evento de ingreso

#### Scenario: Despachar
- **WHEN** se despacha un ingreso
- **THEN** queda un evento de despachado

#### Scenario: Resolver
- **WHEN** se marca resuelto un ingreso
- **THEN** queda un evento de resuelto

### Requirement: Eventos de estado no manuales
Un evento de ingreso, de despachado o de resuelto SHALL aceptarse solo cuando lo registra la base.

#### Scenario: Evento de estado a mano
- **WHEN** se inserta directamente un evento de despachado
- **THEN** la base lo rechaza

### Requirement: Tipos de evento
El tipo de un evento SHALL ser ingreso, alerta, despachado o resuelto.

#### Scenario: Tipo libre
- **WHEN** se inserta un evento con otro tipo
- **THEN** la base lo rechaza

### Requirement: Alerta
Un evento de alerta SHALL aceptarse solo sobre un ingreso en stock.

#### Scenario: Alerta sobre una carga en stock
- **WHEN** se inserta un evento de alerta para un ingreso en stock
- **THEN** se acepta

#### Scenario: Alerta sobre una carga que ya salió
- **WHEN** se inserta un evento de alerta para un ingreso despachado o resuelto
- **THEN** la base lo rechaza

### Requirement: Fecha del evento del servidor
Cada evento SHALL tener como fecha la hora del servidor.

#### Scenario: Fecha enviada por el cliente
- **WHEN** se inserta un evento de alerta con una fecha en el pasado
- **THEN** queda guardado con la hora del servidor

### Requirement: Eventos inmutables
Los eventos SHALL poder insertarse y no modificarse ni borrarse.

#### Scenario: Modificar o borrar
- **WHEN** se intenta modificar o borrar un evento
- **THEN** la base lo rechaza

### Requirement: Datos anteriores
La migración SHALL detenerse, sin aplicar nada, si existen eventos con un tipo fuera de los permitidos.

#### Scenario: Base con datos que no cumplen
- **WHEN** se aplica la migración sobre una base con un evento de tipo libre
- **THEN** la migración falla con un mensaje que lo explica

