## MODIFIED Requirements

### Requirement: Acceso
El formulario de nueva solicitud SHALL estar disponible para el Cliente en `/cliente/requests/new` y para Operaciones en `/ops/requests/new`, y la base SHALL decidir el acceso a los datos y a la creación.

#### Scenario: Persona sin sesión
- **WHEN** alguien sin sesión abre cualquiera de las dos direcciones
- **THEN** la aplicación lo lleva a iniciar sesión

#### Scenario: Otro rol
- **WHEN** un Conductor abre cualquiera de las dos, o un Cliente abre la de Operaciones, o Operaciones abre la del Cliente
- **THEN** la aplicación lo lleva a su inicio

#### Scenario: Enlaces de navegación
- **WHEN** un Cliente o Operaciones abre cualquier pantalla de su área
- **THEN** la navegación incluye «Solicitudes» y «Nueva solicitud»

#### Scenario: Lectura que falla
- **WHEN** no se pueden leer los sitios o los clientes
- **THEN** la pantalla muestra el aviso de servicio no disponible y no un formulario incompleto
