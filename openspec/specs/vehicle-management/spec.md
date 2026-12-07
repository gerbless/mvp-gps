# vehicle-management Specification

## Purpose
TBD - created by archiving change manage-drivers-and-vehicles. Update Purpose after archive.
## Requirements
### Requirement: Acceso solo para Operaciones
Las pantallas de vehículos SHALL estar disponibles solo para Operaciones, y la base SHALL decidir el acceso a los datos.

#### Scenario: Persona sin sesión
- **WHEN** alguien sin sesión abre `/ops/vehicles`
- **THEN** la aplicación lo lleva a iniciar sesión

#### Scenario: Cliente o Conductor
- **WHEN** un Cliente o un Conductor abre `/ops/vehicles`
- **THEN** la aplicación lo lleva a su inicio

#### Scenario: Escritura sin permiso
- **WHEN** una sesión que no es de Operaciones intenta crear o cambiar un vehículo
- **THEN** la base lo rechaza y se informa que no tiene permiso

#### Scenario: Enlace de navegación
- **WHEN** Operaciones abre cualquier pantalla de su área
- **THEN** la navegación incluye un enlace «Vehículos»

### Requirement: Listado de vehículos
Operaciones SHALL ver todos los vehículos ordenados por patente, con su tipo y su estado, activos e inactivos.

#### Scenario: Lista con vehículos
- **WHEN** Operaciones abre `/ops/vehicles`
- **THEN** ve cada vehículo con su patente, su tipo en español y si está activo o inactivo

#### Scenario: Sin vehículos
- **WHEN** no existe ningún vehículo
- **THEN** la pantalla lo dice e invita a crear el primero

#### Scenario: Servicio no disponible
- **WHEN** no se pueden leer los datos
- **THEN** se muestra el aviso de servicio no disponible y no una lista vacía

### Requirement: Alta de vehículo
Operaciones SHALL crear un vehículo con patente y tipo, y la pantalla SHALL indicar qué dato corregir conservando lo escrito.

#### Scenario: Alta correcta
- **WHEN** Operaciones envía una patente y un tipo válidos
- **THEN** el vehículo aparece en la lista, activo, con la patente sin espacios en los extremos

#### Scenario: Patente vacía
- **WHEN** la patente está en blanco o no tiene ninguna letra ni dígito
- **THEN** no se crea nada y se pide una patente válida

#### Scenario: Patente repetida
- **WHEN** la patente solo difiere de la de otro vehículo en mayúsculas, espacios o guiones
- **THEN** no se crea nada y se informa que ese vehículo ya existe

#### Scenario: Tipo inválido
- **WHEN** el tipo no es camión, tracto ni semirremolque
- **THEN** no se crea nada y se pide elegir un tipo

### Requirement: Edición de vehículo
Operaciones SHALL cambiar la patente y el tipo de un vehículo con las mismas reglas del alta.

#### Scenario: Edición correcta
- **WHEN** Operaciones guarda una patente y un tipo válidos
- **THEN** la lista muestra los datos nuevos

#### Scenario: Patente de otro vehículo
- **WHEN** la nueva patente coincide con la de otro vehículo
- **THEN** no se cambia nada y se informa que ya existe

#### Scenario: Vehículo inexistente
- **WHEN** el vehículo ya no existe o no se puede ver
- **THEN** se informa que no existe o que no hay permiso, sin dar a entender que se guardó

### Requirement: Activar y desactivar
Operaciones SHALL desactivar y reactivar un vehículo sin borrarlo, y un vehículo desactivado SHALL seguir en el listado.

#### Scenario: Desactivar
- **WHEN** Operaciones desactiva un vehículo activo
- **THEN** sigue en la lista marcado como inactivo y conserva su historial

#### Scenario: Reactivar
- **WHEN** Operaciones reactiva un vehículo inactivo
- **THEN** vuelve a figurar como activo

