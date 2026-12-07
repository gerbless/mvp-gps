## MODIFIED Requirements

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
