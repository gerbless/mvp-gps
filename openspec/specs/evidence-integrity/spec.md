# evidence-integrity Specification

## Purpose
TBD - created by archiving change harden-evidence-links-notifications. Update Purpose after archive.
## Requirements
### Requirement: Fecha de la evidencia puesta por el servidor
Cada evidencia SHALL tener como fecha la hora del servidor al insertarla, sin importar el valor que envíe quien la inserta.

#### Scenario: Fecha enviada por el cliente
- **WHEN** se inserta una evidencia con una fecha del pasado o del futuro
- **THEN** queda guardada con la hora del servidor

### Requirement: Ruta del archivo
La ruta de cada archivo de evidencia SHALL tener texto visible y SHALL ser única.

#### Scenario: Ruta vacía
- **WHEN** se inserta una evidencia con la ruta vacía o solo con espacios
- **THEN** la base lo rechaza

#### Scenario: Ruta repetida
- **WHEN** se inserta una evidencia con una ruta que ya existe, aunque sea de otro viaje
- **THEN** la base lo rechaza

### Requirement: Firmante solo en el documento de entrega
El nombre del firmante SHALL aceptarse solo en un documento de la etapa de entrega y con texto visible.

#### Scenario: Firmante en una foto
- **WHEN** se inserta una foto, un video o un documento de otra etapa con nombre de firmante
- **THEN** la base lo rechaza

#### Scenario: Firmante en blanco
- **WHEN** se inserta un documento de entrega con el firmante vacío o solo con espacios
- **THEN** la base lo rechaza

#### Scenario: Documento de entrega firmado
- **WHEN** se inserta un documento de entrega con el nombre del firmante
- **THEN** se acepta, y el viaje puede marcarse entregado

### Requirement: Evidencia inmutable
La evidencia SHALL poder insertarse y no modificarse ni borrarse.

#### Scenario: Modificar o borrar
- **WHEN** se intenta modificar o borrar una evidencia
- **THEN** la base lo rechaza

### Requirement: Datos anteriores
La migración SHALL detenerse, sin aplicar nada, si existen evidencias con ruta vacía o repetida, o con firmante donde no corresponde.

#### Scenario: Base con datos que no cumplen
- **WHEN** se aplica la migración sobre una base con dos evidencias de la misma ruta
- **THEN** la migración falla con un mensaje que lo explica

