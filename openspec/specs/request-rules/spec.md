# request-rules Specification

## Purpose
TBD - created by archiving change harden-requests-and-trips. Update Purpose after archive.
## Requirements
### Requirement: Motivo de rechazo
Una solicitud rechazada SHALL tener un motivo con texto visible.

#### Scenario: Rechazar sin motivo
- **WHEN** una solicitud pasa a rechazada sin motivo o con el motivo en blanco
- **THEN** la base lo rechaza

#### Scenario: Rechazar con motivo
- **WHEN** una solicitud pasa a rechazada con un motivo
- **THEN** el cambio se acepta

#### Scenario: Otros estados
- **WHEN** una solicitud en otro estado no tiene motivo
- **THEN** el cambio se acepta

### Requirement: Contactos completos
Un contacto de solicitud SHALL tener nombre y teléfono con al menos un carácter visible.

#### Scenario: Nombre o teléfono en blanco
- **WHEN** se crea o modifica un contacto con el nombre o el teléfono vacío o solo con espacios
- **THEN** la base lo rechaza

### Requirement: Datos anteriores
La migración SHALL detenerse, sin aplicar nada, si existen solicitudes rechazadas sin motivo o contactos en blanco.

#### Scenario: Base con datos que no cumplen
- **WHEN** se aplica la migración sobre una base con una solicitud rechazada sin motivo
- **THEN** la migración falla con un mensaje que lo explica

