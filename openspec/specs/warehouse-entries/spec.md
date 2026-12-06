# warehouse-entries Specification

## Purpose
TBD - created by archiving change harden-warehouse. Update Purpose after archive.
## Requirements
### Requirement: Origen del ingreso
Un ingreso desde viaje SHALL tener el viaje, un ingreso de tercero SHALL no tenerlo, y un viaje SHALL ingresar una sola vez.

#### Scenario: Ingreso de viaje sin viaje
- **WHEN** se crea un ingreso con origen viaje sin viaje
- **THEN** la base lo rechaza

#### Scenario: Ingreso de tercero con viaje
- **WHEN** se crea un ingreso de tercero con un viaje
- **THEN** la base lo rechaza

#### Scenario: Viaje que ingresa dos veces
- **WHEN** se crea un segundo ingreso desde el mismo viaje
- **THEN** la base lo rechaza

#### Scenario: Ingreso directo de tercero
- **WHEN** se crea un ingreso de tercero con nombre del dueño
- **THEN** se acepta y queda en stock

### Requirement: Viaje entregado
Un ingreso desde viaje SHALL aceptarse solo si el viaje llegó a entregado o cerrado.

#### Scenario: Viaje sin entregar
- **WHEN** se crea un ingreso desde un viaje que no está entregado ni cerrado
- **THEN** la base lo rechaza

#### Scenario: Viaje entregado
- **WHEN** se crea un ingreso desde un viaje entregado
- **THEN** se acepta

### Requirement: Datos del ingreso
El dueño de la carga SHALL tener texto visible, el RUT SHALL tener texto si viene, y el umbral de permanencia SHALL ser mayor que cero.

#### Scenario: Dueño en blanco
- **WHEN** se crea un ingreso con el dueño vacío o solo con espacios
- **THEN** la base lo rechaza

#### Scenario: RUT en blanco
- **WHEN** se crea un ingreso con el RUT vacío o solo con espacios
- **THEN** la base lo rechaza

#### Scenario: Umbral no positivo
- **WHEN** se crea un ingreso con umbral 0 o negativo
- **THEN** la base lo rechaza

### Requirement: Fecha de ingreso del servidor
Cada ingreso SHALL tener como fecha de ingreso y de creación la hora del servidor, sin importar el valor que envíe quien lo crea.

#### Scenario: Fecha enviada por el cliente
- **WHEN** se crea un ingreso con una fecha de ingreso en el pasado
- **THEN** queda guardado con la hora del servidor

### Requirement: Estado inicial y estados finales
Un ingreso SHALL nacer en stock, y SHALL pasar a resuelto a mano o a despachado por el despacho, sin salir de esos estados finales.

#### Scenario: Nace con otro estado
- **WHEN** se crea un ingreso despachado o resuelto
- **THEN** la base lo rechaza

#### Scenario: Resolver una carga en stock
- **WHEN** se marca como resuelto un ingreso en stock
- **THEN** se acepta

#### Scenario: Despachar a mano
- **WHEN** se intenta marcar como despachado un ingreso sin crear su despacho
- **THEN** la base lo rechaza

#### Scenario: Salir de un estado final
- **WHEN** se intenta devolver a stock, o pasar a otro estado, un ingreso despachado o resuelto
- **THEN** la base lo rechaza

### Requirement: Ingreso permanente
Un ingreso SHALL conservar su origen, su viaje y sus fechas, y no se borra; el dueño, el RUT, el cliente, la descripción y el umbral SHALL poder corregirse.

#### Scenario: Cambiar el origen, el viaje o las fechas
- **WHEN** se intenta cambiar el origen, el viaje, la fecha de ingreso o la de creación
- **THEN** la base lo rechaza

#### Scenario: Corregir el dueño
- **WHEN** se corrige el nombre del dueño de un ingreso en stock
- **THEN** se acepta

#### Scenario: Borrar
- **WHEN** se intenta borrar un ingreso
- **THEN** la base lo rechaza

### Requirement: Datos anteriores
La migración SHALL detenerse, sin aplicar nada, si existen ingresos que incumplen estas reglas.

#### Scenario: Base con datos que no cumplen
- **WHEN** se aplica la migración sobre una base con un ingreso de tercero que trae un viaje
- **THEN** la migración falla con un mensaje que lo explica

