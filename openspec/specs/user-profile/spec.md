# user-profile Specification

## Purpose
Define qué datos ve cada persona en su perfil, cuáles puede editar y cómo se indica la verificación de su teléfono.
## Requirements
### Requirement: Datos propios
Cada persona con perfil activo SHALL poder ver en su área su nombre, email, rol y teléfono. El Cliente SHALL ver además su organización.

#### Scenario: Vista del perfil
- **WHEN** una persona abre «Mi perfil»
- **THEN** ve su nombre, email, rol y teléfono, o que no tiene teléfono registrado

#### Scenario: Organización del cliente
- **WHEN** un Cliente abre «Mi perfil»
- **THEN** ve el nombre de su organización

#### Scenario: Servicio no disponible
- **WHEN** no se pueden leer los datos del perfil por un fallo del servicio
- **THEN** se pide volver a cargar la página, sin presentar datos como vacíos

### Requirement: Vehículo del conductor
El Conductor SHALL ver en su perfil la patente y el tipo de su vehículo asignado.

#### Scenario: Con vehículo
- **WHEN** un Conductor con vehículo asignado abre «Mi perfil»
- **THEN** ve su patente y su tipo

#### Scenario: Sin vehículo
- **WHEN** un Conductor sin vehículo asignado abre «Mi perfil»
- **THEN** se indica que no tiene vehículo asignado

### Requirement: Edición de datos básicos
Cada persona con perfil activo SHALL poder cambiar su nombre y su teléfono. La base de datos MUST impedir que con esa edición cambie otro dato u otro perfil.

#### Scenario: Cambio válido
- **WHEN** guarda un nombre y un teléfono válidos
- **THEN** quedan guardados y se confirma el cambio

#### Scenario: Datos inválidos
- **WHEN** deja el nombre vacío o escribe un teléfono que no está en formato internacional
- **THEN** no se guarda nada, se indica qué corregir y se conserva lo escrito

#### Scenario: Teléfono del conductor
- **WHEN** un Conductor intenta dejar su teléfono vacío
- **THEN** no se guarda nada y se pide el teléfono

#### Scenario: Petición directa
- **WHEN** alguien intenta con su sesión cambiar su rol, organización o estado, u otro perfil
- **THEN** la base de datos no cambia esos datos

#### Scenario: Sin permiso
- **WHEN** una persona anónima, sin perfil o desactivada pide actualizar un perfil
- **THEN** la base de datos lo rechaza

#### Scenario: Falla al guardar
- **WHEN** el cambio no se puede guardar por una falla del servicio
- **THEN** se informa como falla del servicio y no como un dato incorrecto

### Requirement: Estado de verificación del teléfono
El perfil SHALL indicar si el teléfono está verificado. La base de datos MUST borrar esa marca cuando el teléfono cambia y MUST impedir que los roles de la API la pongan.

#### Scenario: Teléfono registrado
- **WHEN** una persona con teléfono abre «Mi perfil»
- **THEN** ve si está «Verificado» o «Sin verificar»

#### Scenario: Cambio de teléfono
- **WHEN** el teléfono de un perfil verificado cambia
- **THEN** queda sin verificar

#### Scenario: Edición sin cambiar el teléfono
- **WHEN** una persona verificada cambia solo su nombre
- **THEN** su teléfono sigue verificado

#### Scenario: Marca puesta sin permiso
- **WHEN** alguien intenta marcar un teléfono como verificado con una sesión de la aplicación
- **THEN** la marca no cambia

