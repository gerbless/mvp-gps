## ADDED Requirements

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
