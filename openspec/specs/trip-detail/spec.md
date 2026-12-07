# trip-detail Specification

## Purpose
TBD - created by archiving change trip-detail-timeline. Update Purpose after archive.
## Requirements
### Requirement: Detalle del viaje para Operaciones
La página `/ops/trips/[id]` SHALL mostrar a Operaciones el código, el estado, el cliente, la ruta, el retiro, el conductor y el vehículo del viaje. El listado de viajes MUST enlazar cada código a su detalle. Otros roles y las visitas sin sesión MUST no verlo; un viaje que no existe MUST ser un 404 y una lectura fallida MUST decir que no se pudo leer, no que no hay datos.

#### Scenario: Abrir un viaje desde el listado
- **WHEN** Operaciones pulsa el código de un viaje en `/ops/trips`
- **THEN** ve su detalle con el estado y los datos clave

#### Scenario: Viaje inexistente
- **WHEN** Operaciones abre el detalle de un viaje que no existe
- **THEN** ve la página de no encontrado

#### Scenario: Lectura fallida
- **WHEN** la lectura del viaje falla
- **THEN** la página dice que no pudo leerse y no muestra un viaje vacío

### Requirement: Cronología de hitos con hora
El detalle SHALL mostrar los eventos del viaje en orden cronológico, cada uno con la hora de Santiago, el cambio de estado, quién lo hizo y el motivo cuando lo hay. Un fallo al leer los eventos MUST mostrarse en su sección sin ocultar la cabecera.

#### Scenario: Un viaje con historial
- **WHEN** un viaje pasó de pendiente a asignado y a aceptado
- **THEN** el detalle lista esos hitos del más antiguo al más reciente, con su hora y su autor

#### Scenario: Un evento con motivo
- **WHEN** un evento guardó un motivo
- **THEN** el detalle lo muestra junto al hito

#### Scenario: Sin eventos
- **WHEN** el viaje no tiene eventos
- **THEN** la sección lo dice

### Requirement: Acceso a la evidencia del viaje
El detalle SHALL listar la evidencia del viaje agrupada por etapa, con su tipo y hora, y MUST abrir cada archivo con una URL firmada de corta duración creada en el servidor con la sesión de Operaciones. El bucket MUST seguir privado. Un archivo que no pueda firmarse MUST indicarse sin ocultar los demás.

#### Scenario: Un viaje con evidencia
- **WHEN** el viaje tiene fotos y un documento de la etapa de salida
- **THEN** el detalle las muestra bajo esa etapa y cada una abre con un enlace temporal

#### Scenario: Sin evidencia
- **WHEN** el viaje no tiene evidencia
- **THEN** la sección lo dice

#### Scenario: Evidencia de otro viaje
- **WHEN** un cliente o un conductor ajeno al viaje intenta leer sus eventos, sus filas de evidencia o sus archivos
- **THEN** la base no devuelve nada

