# evidence-link-resolution Specification

## Purpose
TBD - created by archiving change harden-rls. Update Purpose after archive.
## Requirements
### Requirement: Resolver un enlace vigente
`resolve_evidence_link` SHALL recibir el hash del token y devolver el código del viaje y su evidencia (identificador, etapa, tipo, ruta y fecha), ordenada por fecha, cuando el enlace existe, no venció y no fue revocado.

#### Scenario: Enlace vigente
- **WHEN** se resuelve el hash de un enlace vigente de un viaje con evidencia
- **THEN** devuelve el código del viaje y una fila por cada evidencia de ese viaje

#### Scenario: Enlace de otro viaje
- **WHEN** existen dos enlaces vigentes de dos viajes y se resuelve el primero
- **THEN** no devuelve evidencia del segundo viaje

### Requirement: Enlace no válido
Un hash inexistente, vencido o revocado SHALL devolver cero filas, sin distinguir la causa, y no registrar ningún acceso.

#### Scenario: Hash inexistente
- **WHEN** se resuelve un hash que no corresponde a ningún enlace
- **THEN** devuelve cero filas

#### Scenario: Enlace vencido
- **WHEN** se resuelve el hash de un enlace cuya vigencia terminó
- **THEN** devuelve cero filas y no registra un acceso

#### Scenario: Enlace revocado
- **WHEN** se resuelve el hash de un enlace revocado
- **THEN** devuelve cero filas y no registra un acceso

### Requirement: Registro de accesos
Cada resolución de un enlace vigente SHALL registrar un acceso en `link_accesses`, con la fecha del servidor.

#### Scenario: Resolución repetida
- **WHEN** se resuelve dos veces el mismo enlace vigente
- **THEN** quedan dos accesos registrados

#### Scenario: Enlace vigente sin evidencia
- **WHEN** se resuelve un enlace vigente de un viaje sin evidencia
- **THEN** devuelve cero filas y registra el acceso

### Requirement: Sin datos de más
La resolución SHALL no devolver el conductor, el vehículo, el firmante, la ubicación, el cliente, el autor ni el hash de archivo.

#### Scenario: Columnas devueltas
- **WHEN** se consulta la forma del resultado de la función
- **THEN** solo contiene el código del viaje, el identificador, la etapa, el tipo, la ruta y la fecha de la evidencia

### Requirement: Solo el servidor resuelve
Solo `service_role` SHALL poder ejecutar la función.

#### Scenario: Llamada de un anónimo
- **WHEN** un usuario anónimo llama a la función
- **THEN** la base le niega el permiso

#### Scenario: Llamada de un usuario con sesión
- **WHEN** Operaciones, un cliente o un conductor con sesión llama a la función
- **THEN** la base le niega el permiso

#### Scenario: Llamada del servidor
- **WHEN** `service_role` llama a la función con el hash de un enlace vigente
- **THEN** obtiene la evidencia

