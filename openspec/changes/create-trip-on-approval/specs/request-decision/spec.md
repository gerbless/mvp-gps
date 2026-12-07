## MODIFIED Requirements

### Requirement: Aprobar
Aprobar SHALL pasar una solicitud `enviada` a `aprobada`, registrar quién y cuándo decidió y crear su viaje `pendiente` en la misma transacción.

#### Scenario: Aprobación
- **WHEN** Operaciones aprueba una solicitud `enviada`
- **THEN** su estado es `aprobada`, `decided_by` es esa persona, `decided_at` es el instante de la decisión, no tiene motivo de rechazo y tiene un viaje `pendiente`

#### Scenario: El motivo se ignora al aprobar
- **WHEN** se aprueba enviando además un texto de motivo
- **THEN** la solicitud queda aprobada sin motivo de rechazo
