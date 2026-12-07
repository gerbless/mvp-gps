# request-decision Specification

## Purpose
TBD - created by archiving change decide-transport-request. Update Purpose after archive.
## Requirements
### Requirement: Quién puede decidir
Solo Operaciones SHALL poder aprobar o rechazar una solicitud, y la base SHALL aplicar la regla.

#### Scenario: Operaciones decide
- **WHEN** Operaciones aprueba o rechaza una solicitud enviada
- **THEN** la decisión se guarda

#### Scenario: Cliente y conductor
- **WHEN** un Cliente, un Conductor o alguien sin sesión intenta decidir
- **THEN** la base lo rechaza con `42501` y la solicitud no cambia

#### Scenario: Solicitud inexistente o no visible
- **WHEN** el id no existe o la sesión no puede verla
- **THEN** la base responde `LT502` y no cambia nada

#### Scenario: Decisión desconocida
- **WHEN** la decisión no es `aprobada` ni `rechazada`
- **THEN** la base responde `LT501`

### Requirement: Aprobar
Aprobar SHALL pasar una solicitud `enviada` a `aprobada`, registrar quién y cuándo decidió y crear su viaje `pendiente` en la misma transacción.

#### Scenario: Aprobación
- **WHEN** Operaciones aprueba una solicitud `enviada`
- **THEN** su estado es `aprobada`, `decided_by` es esa persona, `decided_at` es el instante de la decisión, no tiene motivo de rechazo y tiene un viaje `pendiente`

#### Scenario: El motivo se ignora al aprobar
- **WHEN** se aprueba enviando además un texto de motivo
- **THEN** la solicitud queda aprobada sin motivo de rechazo

### Requirement: Rechazar con motivo
Rechazar SHALL exigir un motivo de 1 a 500 caracteres sin contar los espacios de los extremos, y SHALL registrarlo junto con quién y cuándo decidió.

#### Scenario: Rechazo con motivo
- **WHEN** Operaciones rechaza una solicitud `enviada` con el motivo «Sin camiones esa semana»
- **THEN** su estado es `rechazada`, su motivo es ese texto sin espacios en los extremos y quedan registrados quién y cuándo

#### Scenario: Sin motivo
- **WHEN** el motivo falta, está vacío o solo tiene espacios (incluido el espacio duro)
- **THEN** la base responde `LT503` y la solicitud sigue `enviada`

#### Scenario: Motivo largo
- **WHEN** el motivo mide 501 caracteres
- **THEN** la base responde `LT503`
- **WHEN** mide 500
- **THEN** se acepta

### Requirement: Una decisión es definitiva
Una solicitud decidida SHALL no poder cambiar de decisión, y repetir la misma decisión SHALL ser inofensivo.

#### Scenario: Misma decisión repetida
- **WHEN** se aprueba una solicitud ya aprobada, o se rechaza una ya rechazada con otro motivo
- **THEN** la base devuelve su estado y no cambia el motivo, ni quién ni cuándo decidió

#### Scenario: Decisión contraria
- **WHEN** se rechaza una solicitud aprobada, o se aprueba una rechazada
- **THEN** la base responde `LT504` y no cambia nada

#### Scenario: Otro estado
- **WHEN** la solicitud está `en_ejecucion`, `completada` o `cancelada`
- **THEN** cualquier decisión responde `LT504`

#### Scenario: Dos personas a la vez
- **WHEN** dos sesiones deciden la misma solicitud al mismo tiempo, una aprobando y otra rechazando
- **THEN** una decisión se aplica, la otra recibe `LT504` y la solicitud queda con una sola

### Requirement: Acciones de servidor
Las acciones SHALL validar los datos antes de llamar a la base y mostrar mensajes en español.

#### Scenario: Motivo vacío en la interfaz
- **WHEN** Operaciones envía el rechazo sin motivo
- **THEN** la acción responde «Ingresa el motivo del rechazo.» sin llamar a la base

#### Scenario: Motivo largo en la interfaz
- **WHEN** Operaciones envía el rechazo con un motivo de más de 500 caracteres
- **THEN** la acción responde «El motivo tiene hasta 500 caracteres.», sin llamar a la base, y conserva lo escrito

#### Scenario: Ya decidida
- **WHEN** la base responde `LT504`
- **THEN** la acción responde «Esta solicitud ya fue decidida.» y refresca las pantallas

#### Scenario: Sin sesión
- **WHEN** la persona no tiene sesión
- **THEN** la acción la lleva a iniciar sesión sin llamar a la base

#### Scenario: Sin permiso
- **WHEN** la base responde `42501`
- **THEN** la acción responde «No tienes permiso para decidir solicitudes.»

#### Scenario: Solicitud que no es válida
- **WHEN** el identificador no es un UUID
- **THEN** la acción responde «No encontramos la solicitud.» sin llamar a la base

#### Scenario: Servicio caído
- **WHEN** la base no responde
- **THEN** la acción responde con el aviso de servicio no disponible y no confirma nada

#### Scenario: Pantallas al día
- **WHEN** una decisión se guarda
- **THEN** los listados y detalles de ambas áreas se refrescan para no mostrar el estado anterior

### Requirement: Los datos anteriores no cambian
La migración SHALL ser aditiva y SHALL dejar intactas las solicitudes existentes.

#### Scenario: Actualización sobre datos
- **WHEN** la migración se aplica sobre una base de la versión anterior con solicitudes en varios estados
- **THEN** ninguna fila cambia y `decided_by` y `decided_at` quedan nulos

