# driver-vehicle-assignment Specification

## Purpose
TBD - created by archiving change assign-vehicles-to-drivers. Update Purpose after archive.
## Requirements
### Requirement: Acceso solo para Operaciones
La ficha de asignación de un conductor SHALL estar disponible solo para Operaciones, y la base SHALL decidir el acceso a los datos y a los cambios.

#### Scenario: Persona sin sesión
- **WHEN** alguien sin sesión abre `/ops/drivers/[id]`
- **THEN** la aplicación lo lleva a iniciar sesión

#### Scenario: Cliente o Conductor
- **WHEN** un Cliente o un Conductor abre esa ficha
- **THEN** la aplicación lo lleva a su inicio

#### Scenario: Cuenta que no es conductor
- **WHEN** Operaciones abre la ficha de un id que no es de un conductor, no existe o no es un UUID
- **THEN** la aplicación muestra «no encontrado»

### Requirement: Ver los vehículos de un conductor
La ficha SHALL mostrar el nombre, el teléfono y el estado de la cuenta del conductor, y los vehículos que tiene ahora con su patente y tipo.

#### Scenario: Conductor con vehículos
- **WHEN** Operaciones abre la ficha de un conductor con asignaciones abiertas
- **THEN** ve cada vehículo con su patente y su tipo, ordenados por patente

#### Scenario: Conductor sin vehículos
- **WHEN** el conductor no tiene asignaciones abiertas
- **THEN** la ficha dice «Sin vehículo asignado»

#### Scenario: Lectura que falla
- **WHEN** no se pueden leer las cuentas, las asignaciones o los vehículos
- **THEN** la pantalla muestra el aviso de servicio no disponible y no una lista vacía

#### Scenario: Ir a la cuenta
- **WHEN** Operaciones elige editar la cuenta desde la ficha
- **THEN** llega a `/ops/users/[id]` de ese conductor

### Requirement: Asignar un vehículo
Operaciones SHALL poder asignar a un conductor un vehículo activo que aún no tenga, y la base SHALL registrar quién y cuándo.

#### Scenario: Asignación válida
- **WHEN** Operaciones elige un vehículo activo y confirma
- **THEN** el vehículo aparece entre los del conductor y desaparece de los asignables, y se confirma con «Vehículo asignado.»

#### Scenario: Varios vehículos
- **WHEN** el conductor ya tiene un vehículo y se le asigna otro
- **THEN** conserva ambos

#### Scenario: Ofrece solo lo asignable
- **WHEN** Operaciones abre la ficha
- **THEN** la lista para asignar incluye solo vehículos activos que el conductor no tiene vigentes

#### Scenario: Sin elegir vehículo o valor inválido
- **WHEN** se confirma sin elegir vehículo o con un id que no es un UUID
- **THEN** se explica que hay que elegir un vehículo y no se escribe nada

#### Scenario: Vehículo ya asignado
- **WHEN** el par ya está asignado, por ejemplo por otra persona a la vez
- **THEN** se explica que el conductor ya tiene ese vehículo

#### Scenario: Vehículo inexistente
- **WHEN** el vehículo o el conductor ya no existen
- **THEN** se explica que no se pudo asignar porque ya no existe

#### Scenario: Sin permiso
- **WHEN** quien actúa no es Operaciones
- **THEN** no cambia nada y se explica que no tiene permiso

### Requirement: Quitar un vehículo
Operaciones SHALL poder quitar un vehículo de un conductor cerrando la asignación, sin borrar su historial.

#### Scenario: Quitar
- **WHEN** Operaciones quita un vehículo vigente
- **THEN** deja de aparecer entre los del conductor, la asignación queda cerrada con fecha y firma, y se confirma con «Vehículo quitado.»

#### Scenario: Viaje sin terminar
- **WHEN** un viaje sin terminar usa ese conductor con ese vehículo
- **THEN** no se quita y se explica que hay un viaje sin terminar con ese vehículo

#### Scenario: Ya no estaba asignado
- **WHEN** la asignación ya estaba cerrada o no existe
- **THEN** no cambia nada y se explica que la asignación ya no existía

#### Scenario: Reasignar tras quitar
- **WHEN** se vuelve a asignar un vehículo antes quitado
- **THEN** se crea una asignación nueva y el historial anterior se conserva

### Requirement: El conductor ve sus vehículos
El perfil del conductor SHALL mostrar todos los vehículos que tiene vigentes, leídos con su propia sesión.

#### Scenario: Con vehículos
- **WHEN** un conductor con asignaciones abiertas abre su perfil
- **THEN** ve cada vehículo con su patente y su tipo, ordenados por patente

#### Scenario: Sin vehículos
- **WHEN** un conductor sin asignaciones abiertas abre su perfil
- **THEN** ve «Sin vehículo asignado»

#### Scenario: Vehículos quitados
- **WHEN** una asignación fue cerrada
- **THEN** su vehículo no aparece en el perfil

#### Scenario: Lectura que falla
- **WHEN** no se pueden leer las asignaciones
- **THEN** el perfil muestra el aviso de servicio no disponible y no «Sin vehículo asignado»

#### Scenario: Otros roles
- **WHEN** un Cliente u Operaciones abre su perfil
- **THEN** no ve ninguna entrada de vehículo

