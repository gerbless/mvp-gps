# trip-exceptions Specification

## Purpose
TBD - created by archiving change harden-trip-rules. Update Purpose after archive.
## Requirements
### Requirement: Una excepción declara su regla
Toda excepción de viaje SHALL declarar la regla que libera, `salida` o `entrega`, y solo libera esa regla.

#### Scenario: Regla desconocida
- **WHEN** se crea una excepción sin regla o con una regla distinta de `salida` y `entrega`
- **THEN** la base lo rechaza

#### Scenario: Excepción de entrega
- **WHEN** un viaje `en_destino` sin documento firmado pasa a `entregado` con una excepción de `entrega`
- **THEN** se acepta

#### Scenario: Excepción de salida para entregar
- **WHEN** un viaje `en_destino` sin documento firmado pasa a `entregado` con una excepción de `salida`
- **THEN** la base lo rechaza

### Requirement: Una excepción tiene motivo y autor válidos
El motivo SHALL tener texto y el autor SHALL ser un perfil activo de Operaciones; con una sesión, el autor SHALL ser la propia persona.

#### Scenario: Motivo en blanco
- **WHEN** se crea una excepción con un motivo vacío o de solo espacios
- **THEN** la base lo rechaza

#### Scenario: Autor que no es de Operaciones
- **WHEN** se crea una excepción cuyo autor es un conductor o un cliente
- **THEN** la base lo rechaza

#### Scenario: Autor desactivado
- **WHEN** se crea una excepción cuyo autor es un perfil de Operaciones desactivado
- **THEN** la base lo rechaza

#### Scenario: Autoría de otra persona
- **WHEN** Operaciones, con su sesión, crea una excepción a nombre de otra persona de Operaciones
- **THEN** la base lo rechaza

#### Scenario: Excepción válida
- **WHEN** Operaciones, con su sesión, crea una excepción con motivo y a su propio nombre
- **THEN** se acepta, con la fecha fijada por el servidor

### Requirement: Una excepción es inmutable
Una excepción SHALL poder consultarse siempre que exista y no SHALL poder modificarse ni borrarse.

#### Scenario: Modificar
- **WHEN** se actualiza una excepción, también por el dueño de la base
- **THEN** la base lo rechaza

#### Scenario: Borrar
- **WHEN** se borra una excepción, también por el dueño de la base
- **THEN** la base lo rechaza

### Requirement: Quién consulta las excepciones
`trip_has_exception` SHALL responder solo a Operaciones y al servidor.

#### Scenario: Anónimo
- **WHEN** un usuario anónimo llama a la función
- **THEN** la base le niega el permiso

#### Scenario: Cliente o conductor
- **WHEN** un cliente o un conductor llama a la función
- **THEN** recibe falso, aunque exista una excepción del viaje

### Requirement: Excepciones existentes al actualizar
La migración SHALL detenerse si hay excepciones sin una regla declarada.

#### Scenario: Excepciones previas
- **WHEN** se aplica la migración sobre una base con filas en `trip_exceptions`
- **THEN** se detiene con un mensaje que pide decidir a mano qué regla libera cada una, y no cambia nada

