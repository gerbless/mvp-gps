# user-roles Specification

## Purpose
Define los roles y perfiles de las personas usuarias y los permisos mínimos con que la base de datos protege sus datos.
## Requirements
### Requirement: Perfil y rol
Cada perfil SHALL pertenecer a una sola cuenta y tener exactamente un rol: `operaciones`, `cliente` o `conductor`. Una cuenta sin perfil MUST NOT obtener ningún rol.

#### Scenario: Cuenta con perfil
- **WHEN** una persona con perfil activo inicia sesión
- **THEN** la aplicación muestra su nombre y su rol

#### Scenario: Cuenta sin perfil
- **WHEN** una persona sin perfil inicia sesión
- **THEN** la aplicación avisa que la cuenta aún no tiene un rol asignado

### Requirement: Organización del usuario Cliente
Un perfil con rol `cliente` SHALL estar ligado a un cliente. Los demás roles MUST NOT estar ligados a un cliente.

#### Scenario: Cliente sin organización
- **WHEN** se guarda un perfil `cliente` sin cliente asociado
- **THEN** la base de datos lo rechaza

#### Scenario: Otro rol con organización
- **WHEN** se guarda un perfil `operaciones` o `conductor` con cliente asociado
- **THEN** la base de datos lo rechaza

### Requirement: Perfil desactivado
Un perfil desactivado MUST NOT otorgar rol ni acceso a datos de negocio.

#### Scenario: Acceso a datos
- **WHEN** una persona con perfil desactivado consulta datos de negocio
- **THEN** no obtiene filas

#### Scenario: Aviso en la aplicación
- **WHEN** una persona con perfil desactivado inicia sesión
- **THEN** la aplicación avisa que la cuenta está desactivada

### Requirement: Lectura del rol desde la aplicación
La aplicación SHALL leer el perfil propio con la sesión de la persona. Una persona que no es de `operaciones` MUST NOT leer ni modificar perfiles ajenos, ni cambiar su propio rol.

#### Scenario: Perfil ajeno
- **WHEN** un usuario `cliente` o `conductor` consulta los perfiles
- **THEN** solo obtiene el suyo

#### Scenario: Cambio de rol propio
- **WHEN** un usuario `cliente` o `conductor` intenta cambiar su rol
- **THEN** el perfil no cambia

#### Scenario: Servicio no disponible
- **WHEN** el perfil no se puede leer por un fallo del servicio
- **THEN** la aplicación informa el fallo y no presenta la cuenta como sin rol

### Requirement: Permisos mínimos de la API

La base de datos SHALL impedir que los roles de la API averigüen o destruyan datos fuera de sus permisos, también cuando la consulta no pasa por una política de filas.

#### Scenario: Consulta de excepciones

- **WHEN** una persona anónima, sin perfil, desactivada o que no es de Operaciones consulta si un viaje tiene una excepción autorizada
- **THEN** no obtiene esa información, y Operaciones y el servidor sí

#### Scenario: Conductor desactivado

- **WHEN** se pregunta si un conductor desactivado es el conductor de un viaje
- **THEN** la respuesta es negativa

#### Scenario: Vaciado de tablas

- **WHEN** un rol público de la API (`anon` o `authenticated`) intenta vaciar una tabla de negocio
- **THEN** la base de datos lo rechaza

#### Scenario: Suplantación con tablas temporales

- **WHEN** una sesión crea una tabla temporal con el nombre de una tabla de negocio
- **THEN** las funciones de autorización siguen leyendo la tabla real

