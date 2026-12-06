# vehicle-usage Specification

## Purpose
TBD - created by archiving change harden-identity-and-masters. Update Purpose after archive.
## Requirements
### Requirement: Varios vehículos por conductor
Un conductor SHALL poder tener varios vehículos asignados a la vez, y un vehículo SHALL poder estar asignado a varios conductores.

#### Scenario: Vehículo compartido
- **WHEN** se asigna el mismo vehículo a dos conductores y a uno de ellos un segundo vehículo
- **THEN** las tres asignaciones quedan vigentes

#### Scenario: Asignación repetida
- **WHEN** se asigna a un conductor un vehículo que ya tiene vigente
- **THEN** la base lo rechaza

### Requirement: Historial de asignaciones
Cada asignación SHALL conservar desde cuándo y hasta cuándo estuvo vigente.

#### Scenario: Quitar y volver a asignar
- **WHEN** se quita un vehículo a un conductor y luego se le asigna otra vez
- **THEN** quedan dos registros, uno cerrado y uno vigente

#### Scenario: Cuenta con historial
- **WHEN** se intenta borrar la cuenta de un conductor que tiene historial de vehículos
- **THEN** la base lo rechaza; la cuenta se puede desactivar

#### Scenario: Borrado del historial
- **WHEN** se intenta borrar una asignación o modificar una cerrada
- **THEN** la base lo rechaza

### Requirement: Un vehículo por viaje
Cada viaje asignado SHALL tener un conductor y un solo vehículo, asignado a ese conductor.

#### Scenario: Vehículo no asignado al conductor
- **WHEN** se crea o asigna un viaje con un vehículo que el conductor no tiene vigente
- **THEN** el viaje se guarda y el vehículo queda asignado al conductor, marcado como originado por un viaje

#### Scenario: Quitar un vehículo en uso
- **WHEN** se intenta quitar una asignación que usa un viaje sin finalizar
- **THEN** la base lo rechaza

#### Scenario: Cambio después de aceptar
- **WHEN** se intenta cambiar el conductor o el vehículo de un viaje aceptado o posterior
- **THEN** la base lo rechaza

### Requirement: Un viaje activo a la vez
Un conductor SHALL tener como máximo un viaje activo, y un vehículo SHALL estar como máximo en un viaje activo.

#### Scenario: Varios viajes programados
- **WHEN** se asignan varios viajes a un mismo conductor
- **THEN** todos quedan asignados

#### Scenario: Segundo viaje del conductor
- **WHEN** un conductor con un viaje activo intenta aceptar otro
- **THEN** la base lo rechaza

#### Scenario: Vehículo ocupado
- **WHEN** se intenta aceptar un viaje cuyo vehículo está en otro viaje activo
- **THEN** la base lo rechaza

#### Scenario: Viaje terminado
- **WHEN** el viaje activo pasa a `entregado` o `no_entregado`
- **THEN** el conductor y el vehículo pueden iniciar otro

#### Scenario: Aceptaciones simultáneas
- **WHEN** un conductor acepta dos viajes al mismo tiempo
- **THEN** solo uno queda aceptado

### Requirement: Historial de uso de vehículos
La base SHALL registrar por cada viaje qué conductor usó qué vehículo, con qué origen y destino, desde que lo aceptó hasta que terminó.

#### Scenario: Uso registrado
- **WHEN** un viaje se acepta y luego se entrega
- **THEN** existe un registro de uso con viaje, conductor, vehículo, origen, destino, inicio, fin y resultado

#### Scenario: Destino del viaje
- **WHEN** Operaciones consulta el uso de un vehículo
- **THEN** puede llegar desde el registro al viaje, a la solicitud y al sitio de destino

#### Scenario: Destino editado después
- **WHEN** se cambia la dirección de la solicitud o del sitio después de aceptar el viaje
- **THEN** el registro conserva el origen y destino que tenía al aceptar

#### Scenario: Viaje no entregado
- **WHEN** se intenta cerrar un viaje que no fue entregado, o crear un viaje ya cerrado
- **THEN** la base lo rechaza, y su uso nunca figura como entregado

#### Scenario: Consulta tras rotar el vehículo
- **WHEN** el vehículo se quita a un conductor y se asigna a otro
- **THEN** el uso anterior sigue mostrando al conductor que lo hizo

#### Scenario: Registro protegido
- **WHEN** un usuario intenta crear, editar o borrar un registro de uso
- **THEN** la base lo rechaza

#### Scenario: Visibilidad
- **WHEN** un conductor consulta asignaciones o usos
- **THEN** solo ve los propios, y Operaciones ve todos

