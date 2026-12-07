# trip-incidents Specification

## Purpose
TBD - created by archiving change incidents-and-exceptions. Update Purpose after archive.
## Requirements
### Requirement: Registrar una incidencia con motivo
La función `register_incident(viaje, tipo, descripcion, clave)` SHALL registrar una incidencia del viaje con su tipo y su descripción, el autor y la hora puestos por el servidor. La ejecutan Operaciones y el conductor del viaje; los demás roles y las llamadas sin sesión MUST recibir `42501`. MUST rechazar con `LT803` un tipo o una descripción vacíos, con `LT801` un viaje que no existe o que un conductor no tiene asignado, y con `LT802` un viaje cerrado, cancelado o rechazado.

#### Scenario: Operaciones registra una incidencia
- **WHEN** Operaciones registra una incidencia con tipo y descripción en un viaje en curso
- **THEN** queda guardada con su autor y la hora del servidor y la función devuelve su identificador

#### Scenario: El conductor registra una incidencia de su viaje
- **WHEN** el conductor del viaje registra una incidencia
- **THEN** queda guardada a su nombre

#### Scenario: Un conductor ajeno
- **WHEN** un conductor que no tiene el viaje intenta registrar una incidencia
- **THEN** la base responde `LT801`, como si el viaje no existiera

#### Scenario: Sin motivo
- **WHEN** se registra una incidencia con la descripción vacía o solo espacios
- **THEN** la base responde `LT803` y no guarda nada

#### Scenario: Viaje cerrado
- **WHEN** se registra una incidencia en un viaje cerrado
- **THEN** la base responde `LT802`

#### Scenario: Un reintento no duplica
- **WHEN** se repite la llamada con la misma clave
- **THEN** la función devuelve la incidencia ya registrada y no crea otra

### Requirement: Las incidencias no se modifican
Las incidencias SHALL ser de solo agregar: ningún rol MUST poder modificarlas ni borrarlas, ni escribir en la tabla por la API fuera de la función. El autor y la hora los MUST fijar el servidor.

#### Scenario: Modificar o borrar
- **WHEN** Operaciones o un conductor intenta cambiar o borrar una incidencia, o insertarla directamente
- **THEN** la base lo rechaza y la incidencia queda igual

#### Scenario: Quien la ve
- **WHEN** Operaciones y el conductor del viaje leen las incidencias
- **THEN** Operaciones ve todas y el conductor solo las de sus viajes

### Requirement: Incidencia y estado no entregado
Un viaje SHALL poder pasar a `no_entregado` una vez registrada una incidencia, como hasta ahora (`LT604`).

#### Scenario: No entregado con incidencia
- **WHEN** Operaciones registra una incidencia en un viaje en tránsito y lo pasa a `no_entregado`
- **THEN** la transición se acepta

