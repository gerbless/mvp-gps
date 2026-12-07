# trip-events Specification

## Purpose
TBD - created by archiving change harden-requests-and-trips. Update Purpose after archive.
## Requirements
### Requirement: Registro automático de cada cambio de estado
La base SHALL registrar un evento por cada cambio de estado de un viaje, con el estado anterior, el estado nuevo y el actor, dentro de la misma transacción del cambio.

#### Scenario: Crear un viaje
- **WHEN** se crea un viaje
- **THEN** queda un evento sin estado anterior y con el estado inicial

#### Scenario: Cambiar de estado
- **WHEN** un viaje pasa de un estado a otro
- **THEN** queda un evento con ambos estados y el actor que hizo el cambio

#### Scenario: Cambio rechazado
- **WHEN** una transición no está permitida
- **THEN** no queda ningún evento

#### Scenario: Cambio sin cambiar de estado
- **WHEN** se modifica un viaje sin cambiar su estado
- **THEN** no se registra un evento

### Requirement: Eventos coherentes con el viaje
Un evento SHALL describir una transición real: su estado nuevo es el estado actual del viaje y su estado anterior es el estado nuevo del último evento.

#### Scenario: Evento que no coincide con el viaje
- **WHEN** se inserta a mano un evento cuyo estado nuevo no es el estado actual del viaje
- **THEN** la base lo rechaza

#### Scenario: Evento que rompe la cadena
- **WHEN** se inserta a mano un evento cuyo estado anterior no es el estado nuevo del último evento
- **THEN** la base lo rechaza

#### Scenario: Evento repetido
- **WHEN** se inserta a mano un evento con el mismo estado anterior y nuevo
- **THEN** la base lo rechaza

### Requirement: Eventos inmutables
Los eventos SHALL poder insertarse y no modificarse ni borrarse.

#### Scenario: Modificar o borrar
- **WHEN** se intenta modificar o borrar un evento
- **THEN** la base lo rechaza

### Requirement: Viajes existentes con historial al día
Al aplicar la migración, los viajes que existían sin eventos SHALL recibir un evento inicial con su estado actual, y los que tenían un último evento distinto de su estado actual SHALL recibir un evento que cierre la diferencia.

#### Scenario: Migrar datos anteriores
- **WHEN** se aplica la migración sobre una base con viajes sin eventos
- **THEN** cada viaje queda con un evento inicial y los cambios siguientes encadenan con él

#### Scenario: Migrar un viaje con historial desfasado
- **WHEN** se aplica la migración sobre un viaje cuyo último evento no termina en su estado actual
- **THEN** queda un evento que va del último estado registrado al estado actual, y los cambios siguientes se aceptan

### Requirement: El motivo de la transición queda en el historial
El evento de una transición SHALL guardar el motivo que la acompañó, sin espacios sobrantes, o nulo si no hubo; los eventos anteriores MUST conservarse sin cambios.

#### Scenario: Evento con motivo
- **WHEN** una transición se hace con el motivo «  Cliente desistió  »
- **THEN** el evento guarda «Cliente desistió»

#### Scenario: Evento sin motivo
- **WHEN** una transición no lleva motivo
- **THEN** el motivo del evento es nulo

#### Scenario: Eventos anteriores
- **WHEN** se aplica la migración sobre una base con eventos
- **THEN** los eventos existentes no cambian y su motivo es nulo

#### Scenario: Motivo inmutable
- **WHEN** alguien intenta cambiar o borrar el motivo de un evento
- **THEN** la base lo rechaza, como cualquier otro dato del evento

