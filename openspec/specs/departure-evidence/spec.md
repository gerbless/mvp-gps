# departure-evidence Specification

## Purpose
TBD - created by archiving change harden-trip-rules. Update Purpose after archive.
## Requirements
### Requirement: Evidencia mínima de salida
Un viaje SHALL pasar a `en_transito` solo si tiene, en la etapa `salida`, al menos 4 fotos, 1 documento y 1 video, o si tiene una excepción de `salida`.

#### Scenario: Sin evidencia
- **WHEN** un viaje `en_origen` pasa a `en_transito` sin evidencia de salida
- **THEN** la base lo rechaza

#### Scenario: Una sola foto
- **WHEN** un viaje `en_origen` pasa a `en_transito` con una foto de salida
- **THEN** la base lo rechaza

#### Scenario: Falta una pieza
- **WHEN** el viaje tiene 4 fotos y el video pero no el documento, o 4 fotos y el documento pero no el video, o el documento y el video con 3 fotos
- **THEN** la base lo rechaza

#### Scenario: Mínimo completo
- **WHEN** el viaje tiene 4 fotos, 1 documento y 1 video de salida
- **THEN** pasa a `en_transito`

#### Scenario: Evidencia de otra etapa
- **WHEN** las fotos, el documento y el video son de las etapas `llegada` o `entrega`
- **THEN** no cuentan y la base rechaza el paso a `en_transito`

#### Scenario: Evidencia de otro viaje
- **WHEN** la evidencia completa es de otro viaje
- **THEN** no cuenta

#### Scenario: Excepción de salida
- **WHEN** el viaje tiene una excepción de `salida` y no tiene evidencia
- **THEN** pasa a `en_transito`

#### Scenario: Excepción de entrega
- **WHEN** el viaje solo tiene una excepción de `entrega` y no tiene evidencia de salida
- **THEN** la base rechaza el paso a `en_transito`

