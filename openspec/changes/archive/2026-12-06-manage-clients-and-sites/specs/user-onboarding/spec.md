## MODIFIED Requirements

### Requirement: Datos obligatorios
El servidor MUST validar el alta antes de crear nada y la pantalla SHALL indicar qué dato corregir conservando lo escrito.

#### Scenario: Faltan datos comunes
- **WHEN** falta el email, el nombre o el rol, o el email no tiene formato válido
- **THEN** no se crea nada y se indica el dato que falta o está mal

#### Scenario: Cliente sin organización
- **WHEN** se da de alta un Cliente sin elegir ni crear una organización
- **THEN** no se crea nada y se pide la organización

#### Scenario: Organización repetida
- **WHEN** se intenta crear una organización cuyo nombre solo difiere de una existente en mayúsculas o espaciado
- **THEN** no se envía la invitación ni se crea nada, y se pide elegir la existente

#### Scenario: Organización nueva sin RUT o con RUT inválido
- **WHEN** se da de alta un Cliente con una organización nueva sin RUT, o con un RUT que no es válido
- **THEN** no se crea nada, no se envía la invitación y se pide corregir el RUT

#### Scenario: Organización nueva con RUT válido
- **WHEN** se da de alta un Cliente con una organización nueva y un RUT válido escrito con puntos
- **THEN** la organización se crea con el RUT en su forma canónica

#### Scenario: Conductor sin teléfono
- **WHEN** se da de alta un Conductor sin teléfono o con un teléfono que no está en formato internacional
- **THEN** no se crea nada y se pide el teléfono
