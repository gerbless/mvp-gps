# driver-directory Specification

## Purpose
TBD - created by archiving change manage-drivers-and-vehicles. Update Purpose after archive.
## Requirements
### Requirement: Acceso solo para Operaciones
La pantalla de conductores SHALL estar disponible solo para Operaciones, y la base SHALL decidir el acceso a los datos.

#### Scenario: Persona sin sesión
- **WHEN** alguien sin sesión abre `/ops/drivers`
- **THEN** la aplicación lo lleva a iniciar sesión

#### Scenario: Cliente o Conductor
- **WHEN** un Cliente o un Conductor abre `/ops/drivers`
- **THEN** la aplicación lo lleva a su inicio

#### Scenario: Enlace de navegación
- **WHEN** Operaciones abre cualquier pantalla de su área
- **THEN** la navegación incluye un enlace «Conductores»

### Requirement: Listado de conductores
Operaciones SHALL ver los conductores ordenados por nombre, con su teléfono, el estado de su cuenta y los vehículos que tienen vigentes.

#### Scenario: Lista con conductores
- **WHEN** Operaciones abre `/ops/drivers`
- **THEN** ve solo cuentas con rol conductor, cada una con nombre, teléfono y estado Invitado, Activo o Desactivado

#### Scenario: Vehículos vigentes
- **WHEN** un conductor tiene vehículos asignados sin cerrar
- **THEN** la fila muestra la patente de cada uno

#### Scenario: Conductor sin vehículo
- **WHEN** un conductor no tiene ninguna asignación vigente
- **THEN** la fila indica «Sin vehículo» y no es un error

#### Scenario: Sin conductores
- **WHEN** no existe ningún conductor
- **THEN** la pantalla lo dice e invita a dar de alta el primero

#### Scenario: Servicio no disponible
- **WHEN** no se pueden leer los datos
- **THEN** se muestra el aviso de servicio no disponible y no una lista vacía

### Requirement: Alta y edición desde la gestión de usuarios
La pantalla SHALL llevar al alta existente con el rol conductor ya elegido, que envía la invitación de acceso, y a la ficha de cada conductor, desde la cual se asignan sus vehículos y se llega a su cuenta para editarla.

#### Scenario: Nuevo conductor
- **WHEN** Operaciones elige «Nuevo conductor»
- **THEN** abre el alta de usuarios con el rol Conductor seleccionado y el teléfono requerido

#### Scenario: Rol inválido en la dirección
- **WHEN** el alta se abre con un rol que no existe
- **THEN** se ignora y el formulario aparece con su valor inicial de siempre

#### Scenario: Abrir un conductor
- **WHEN** Operaciones elige un conductor de la lista
- **THEN** llega a la ficha `/ops/drivers/[id]` de ese conductor

