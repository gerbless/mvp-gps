# trip-creation Specification

## Purpose
TBD - created by archiving change create-trip-on-approval. Update Purpose after archive.
## Requirements
### Requirement: Aprobar crea el viaje
Aprobar una solicitud SHALL crear, en la misma transacción, un viaje `pendiente` ligado a ella, con el cliente de la solicitud y un código `V-nnnn` autogenerado.

#### Scenario: Aprobación con viaje
- **WHEN** Operaciones aprueba una solicitud `enviada`
- **THEN** existe exactamente un viaje con `request_id` de la solicitud, `client_id` de su cliente, estado `pendiente`, sin conductor ni vehículo y con un código `V-nnnn`

#### Scenario: Rechazar no crea viajes
- **WHEN** Operaciones rechaza una solicitud con motivo
- **THEN** la solicitud no tiene ningún viaje

#### Scenario: Todo o nada
- **WHEN** el viaje no se puede crear
- **THEN** la solicitud sigue `enviada`, sin decisión registrada

### Requirement: Un solo viaje por solicitud
Repetir o competir por la aprobación SHALL NOT crear más de un viaje.

#### Scenario: Aprobación repetida
- **WHEN** se aprueba dos veces la misma solicitud, una tras otra
- **THEN** sigue habiendo un solo viaje y el segundo intento no cambia nada

#### Scenario: Dos aprobaciones a la vez
- **WHEN** dos sesiones de Operaciones aprueban la misma solicitud al mismo tiempo
- **THEN** queda un solo viaje y las dos reciben el estado `aprobada`

#### Scenario: Aprobar y rechazar a la vez
- **WHEN** una sesión aprueba y otra rechaza la misma solicitud al mismo tiempo
- **THEN** si gana el rechazo no hay viaje, y si gana la aprobación hay uno solo; la otra recibe `LT504`

### Requirement: Solicitudes aprobadas anteriores
La migración SHALL crear el viaje de las solicitudes `aprobada` que no tengan ninguno, sin tocar las demás filas.

#### Scenario: Relleno
- **WHEN** se aplica la migración y existe una solicitud `aprobada` sin viaje
- **THEN** queda con un viaje `pendiente`, y volver a aplicar el relleno no crea otro

#### Scenario: Solicitudes que no se tocan
- **WHEN** se aplica la migración
- **THEN** las solicitudes `enviada`, `rechazada` y las que ya tienen viaje quedan igual, sin viajes nuevos

