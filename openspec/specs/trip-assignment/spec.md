# trip-assignment Specification

## Purpose
TBD - created by archiving change assign-trip. Update Purpose after archive.
## Requirements
### Requirement: Operaciones asigna conductor y vehículo
La función `assign_trip(viaje, conductor, vehiculo)` SHALL fijar el conductor y el vehículo de un viaje `pendiente` y pasarlo a `asignado` en una sola operación; MUST dejar el evento de la transición y la asignación en el historial. Solo Operaciones con sesión la ejecuta; los demás roles y las llamadas sin sesión MUST recibir `42501`.

#### Scenario: Asignar un viaje pendiente
- **WHEN** Operaciones asigna un conductor activo y un vehículo activo a un viaje `pendiente`
- **THEN** el viaje queda `asignado` con ese conductor y ese vehículo, con un evento `pendiente → asignado` y una asignación abierta

#### Scenario: El viaje aparece al conductor
- **WHEN** el viaje queda asignado a un conductor
- **THEN** ese conductor lo ve en sus viajes y otro conductor no

#### Scenario: Quien no es Operaciones
- **WHEN** un conductor, un cliente o una llamada sin sesión intenta asignar
- **THEN** la base responde `42501` y el viaje no cambia

#### Scenario: Viaje inexistente
- **WHEN** se asigna un viaje que no existe
- **THEN** la base responde `LT701`

### Requirement: Solo recursos activos
Un viaje SHALL tener como conductor un perfil activo de rol `conductor` y como vehículo uno activo cada vez que se fija o cambia el par o el viaje entra en `asignado`; la base MUST rechazarlo también en un `UPDATE` directo.

#### Scenario: Conductor inactivo
- **WHEN** se asigna un conductor desactivado
- **THEN** la base responde `LT703` y el viaje no cambia

#### Scenario: Perfil que no es conductor
- **WHEN** se asigna el perfil de un usuario de Operaciones o de un cliente como conductor
- **THEN** la base responde `LT703`

#### Scenario: Vehículo inactivo
- **WHEN** se asigna un vehículo desactivado
- **THEN** la base responde `LT704` y el viaje no cambia

#### Scenario: Actualización directa
- **WHEN** Operaciones fija un recurso inactivo con un `UPDATE` sobre `trips`
- **THEN** la base lo rechaza con el mismo código

#### Scenario: Viajes existentes
- **WHEN** un viaje con un recurso hoy inactivo cambia de estado sin cambiar el par
- **THEN** la guarda no lo bloquea

### Requirement: Estados asignables y reasignación
`assign_trip` SHALL aceptar viajes `pendiente` y `asignado`; cualquier otro estado MUST responder `LT702`. Sobre un viaje `asignado` SHALL cambiar el par sin cambiar el estado y dejar la historia de asignaciones.

#### Scenario: Reasignar antes de aceptar
- **WHEN** Operaciones asigna otro conductor a un viaje `asignado`
- **THEN** el viaje sigue `asignado`, la asignación anterior queda cerrada y se abre una nueva

#### Scenario: Viaje ya aceptado
- **WHEN** se asigna un viaje `aceptado` o en un estado posterior, cancelado o cerrado
- **THEN** la base responde `LT702`

### Requirement: Reintentos sin duplicados
Asignar el par que el viaje ya tiene SHALL devolver `asignado` sin escribir; MUST NOT crear eventos ni asignaciones nuevas, y dos llamadas a la vez MUST ordenarse por el bloqueo del viaje.

#### Scenario: Mismo par dos veces
- **WHEN** se asigna dos veces el mismo conductor y vehículo
- **THEN** el viaje tiene un evento de asignación y una asignación abierta

#### Scenario: Dos asignaciones a la vez
- **WHEN** dos personas de Operaciones asignan el mismo par al mismo viaje a la vez
- **THEN** ambas responden `asignado` y queda una sola asignación abierta

### Requirement: La pantalla ofrece solo recursos disponibles
La pantalla de viajes de Operaciones SHALL permitir asignar un viaje `pendiente` eligiendo entre conductores y vehículos activos que no tengan otro viaje activo, y MUST mostrar un mensaje claro si la base rechaza la asignación.

#### Scenario: Opciones disponibles
- **WHEN** Operaciones abre el formulario de un viaje pendiente
- **THEN** solo ve conductores y vehículos activos sin otro viaje activo

#### Scenario: Rechazo de la base
- **WHEN** la asignación es rechazada por un recurso que dejó de ser válido
- **THEN** la pantalla muestra un mensaje que lo dice y el viaje sigue pendiente

