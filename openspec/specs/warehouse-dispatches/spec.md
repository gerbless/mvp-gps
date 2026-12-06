# warehouse-dispatches Specification

## Purpose
TBD - created by archiving change harden-warehouse. Update Purpose after archive.
## Requirements
### Requirement: Un despacho por carga
Una carga SHALL despacharse una sola vez, y solo si está en stock.

#### Scenario: Despachar una carga en stock
- **WHEN** se crea el despacho de un ingreso en stock hacia un viaje de salida
- **THEN** se acepta y el ingreso queda despachado

#### Scenario: Despachar dos veces
- **WHEN** se crea un segundo despacho para el mismo ingreso
- **THEN** la base lo rechaza

#### Scenario: Despachar una carga resuelta
- **WHEN** se crea el despacho de un ingreso resuelto
- **THEN** la base lo rechaza

#### Scenario: Dos despachos en una sola sentencia
- **WHEN** una sentencia inserta dos despachos para el mismo ingreso
- **THEN** la base la rechaza completa

### Requirement: Viaje de salida nuevo
El viaje de salida SHALL ser distinto del viaje de origen del ingreso.

#### Scenario: Mismo viaje de origen
- **WHEN** se crea el despacho de un ingreso desde viaje usando ese mismo viaje como viaje de salida
- **THEN** la base lo rechaza

#### Scenario: Ingreso de tercero
- **WHEN** se crea el despacho de un ingreso de tercero hacia un viaje
- **THEN** se acepta

### Requirement: Viaje de salida vigente
El viaje de salida SHALL no estar cancelado ni rechazado al crear el despacho; si se cancela después, el despacho se conserva.

#### Scenario: Viaje cancelado
- **WHEN** se crea el despacho de un ingreso en stock hacia un viaje cancelado
- **THEN** la base lo rechaza y el ingreso sigue en stock

#### Scenario: Viaje rechazado
- **WHEN** se crea el despacho de un ingreso en stock hacia un viaje rechazado
- **THEN** la base lo rechaza y el ingreso sigue en stock

#### Scenario: Viaje cancelado después del despacho
- **WHEN** se cancela el viaje de salida de una carga ya despachada
- **THEN** el despacho y el estado despachado se conservan

### Requirement: Fecha del despacho del servidor
Cada despacho SHALL tener como fecha de creación la hora del servidor.

#### Scenario: Fecha enviada por el cliente
- **WHEN** se crea un despacho con una fecha en el pasado
- **THEN** queda guardado con la hora del servidor

### Requirement: Despachos inmutables
Los despachos SHALL poder insertarse y no modificarse ni borrarse.

#### Scenario: Modificar o borrar
- **WHEN** se intenta modificar o borrar un despacho
- **THEN** la base lo rechaza

### Requirement: Despacho y resolución simultáneos
Un despacho y una resolución simultáneos del mismo ingreso SHALL dejar uno solo.

#### Scenario: Resolver mientras se despacha
- **WHEN** una sesión despacha un ingreso en stock y otra lo marca resuelto al mismo tiempo
- **THEN** solo una queda registrada y el ingreso tiene un único estado final

### Requirement: Datos anteriores
La migración SHALL detenerse, sin aplicar nada, si existen despachos repetidos para un ingreso, con el viaje de origen como viaje de salida, o inconsistentes con el estado del ingreso.

#### Scenario: Base con datos que no cumplen
- **WHEN** se aplica la migración sobre una base con un ingreso despachado sin despacho
- **THEN** la migración falla con un mensaje que lo explica

