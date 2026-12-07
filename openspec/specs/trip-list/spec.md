# trip-list Specification

## Purpose
TBD - created by archiving change create-trip-on-approval. Update Purpose after archive.
## Requirements
### Requirement: Acceso al listado de viajes
`/ops/trips` SHALL ser solo para Operaciones; las demás personas SHALL ir a su área o a iniciar sesión, igual que el resto de pantallas de Operaciones.

#### Scenario: Operaciones
- **WHEN** Operaciones abre `/ops/trips`
- **THEN** ve el listado de viajes

#### Scenario: Otro rol o sin sesión
- **WHEN** un Cliente, un Conductor o alguien sin sesión abre `/ops/trips`
- **THEN** no ve viajes y es llevado a su área o a iniciar sesión

#### Scenario: Menú
- **WHEN** Operaciones ve el menú
- **THEN** incluye el enlace «Viajes» a `/ops/trips`

### Requirement: Listado de viajes
El listado SHALL mostrar de cada viaje el código, el estado en español, el cliente, el origen y el destino, la fecha de retiro en America/Santiago y un enlace a su solicitud; el más reciente primero y hasta 100.

#### Scenario: Viaje listo para asignar
- **WHEN** se aprobó una solicitud
- **THEN** su viaje aparece en el listado con estado «Pendiente»

#### Scenario: Sin viajes
- **WHEN** no hay viajes
- **THEN** el listado dice que no hay viajes todavía

#### Scenario: Orden
- **WHEN** hay varios viajes
- **THEN** el creado más recientemente va primero

#### Scenario: Estado desconocido
- **WHEN** un viaje tiene un estado que la aplicación no conoce
- **THEN** se escribe tal cual llegó

#### Scenario: Lectura que falla
- **WHEN** no se pueden leer los viajes
- **THEN** la pantalla muestra el aviso de servicio no disponible, no «no hay viajes»

