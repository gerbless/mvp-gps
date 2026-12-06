# master-data Specification

## Purpose
TBD - created by archiving change harden-identity-and-masters. Update Purpose after archive.
## Requirements
### Requirement: Estructura de identidad y maestros
Las tablas de perfiles, clientes, sitios, conductores y vehículos SHALL tener clave primaria UUID y una fecha de creación obligatoria con zona horaria.

#### Scenario: Reconstrucción desde cero
- **WHEN** se aplican las migraciones sobre una base nueva
- **THEN** las cinco tablas existen con clave UUID y `created_at` de tipo `timestamptz` con valor por defecto

### Requirement: Relación entre conductor, perfil y vehículo
Una ficha de conductor SHALL pertenecer a un perfil con rol `conductor`; sus vehículos se asignan según `vehicle-usage`.

#### Scenario: Perfil que no es conductor
- **WHEN** se intenta crear una ficha de conductor para un perfil de otro rol
- **THEN** la base la rechaza

#### Scenario: Cambio de rol con ficha
- **WHEN** se intenta cambiar el rol de un perfil que tiene ficha de conductor
- **THEN** la base lo rechaza

### Requirement: Relación entre cliente y sitio
Cada sitio SHALL pertenecer a un cliente, y un cliente con sitios no se puede borrar.

#### Scenario: Borrado de un cliente con sitios
- **WHEN** se intenta borrar un cliente que tiene sitios
- **THEN** la base lo rechaza y los sitios se conservan

### Requirement: Datos maestros coherentes
La base SHALL rechazar nombres en blanco, patentes vacías o repetidas y coordenadas incompletas o fuera de rango.

#### Scenario: Nombre en blanco
- **WHEN** se guarda un cliente o un sitio cuyo nombre solo tiene espacios
- **THEN** la base lo rechaza

#### Scenario: Patente repetida con otro formato
- **WHEN** ya existe la patente `AB123` y se guarda `ab-123`
- **THEN** la base la rechaza

#### Scenario: Coordenadas inválidas
- **WHEN** se guarda un sitio con una sola coordenada, o con latitud fuera de -90 a 90 o longitud fuera de -180 a 180
- **THEN** la base lo rechaza

### Requirement: Un sitio no cambia de cliente
Un sitio SHALL pertenecer al mismo cliente durante toda su vida, porque solicitudes y viajes lo referencian.

#### Scenario: Cambiar el cliente de un sitio
- **WHEN** se intenta actualizar el cliente de un sitio, también con SQL directo
- **THEN** la base lo rechaza y el sitio conserva su cliente

#### Scenario: Actualizar otros datos del sitio
- **WHEN** se actualiza el nombre, la dirección o las coordenadas de un sitio sin tocar su cliente
- **THEN** se acepta

