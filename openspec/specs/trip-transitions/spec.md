# trip-transitions Specification

## Purpose
TBD - created by archiving change trip-transitions. Update Purpose after archive.
## Requirements
### Requirement: Transición del viaje por la API
El sistema SHALL ofrecer `transition_trip(viaje, estado_destino, motivo)` a los usuarios autenticados, que cambia el estado del viaje, deja su evento y devuelve el estado resultante. MUST NOT estar disponible para un usuario anónimo.

#### Scenario: Transición permitida
- **WHEN** el rol responsable pide una transición permitida de un viaje
- **THEN** el viaje queda en el estado destino, se registra un evento con estado anterior, nuevo, actor y hora, y la función devuelve el nuevo estado

#### Scenario: Viaje inexistente
- **WHEN** se pide una transición de un viaje que no existe
- **THEN** la función falla con `LT601` y no cambia nada

#### Scenario: Sin sesión
- **WHEN** un usuario anónimo, o sin perfil, llama a la función
- **THEN** la llamada es rechazada y no cambia nada

#### Scenario: Transición no permitida
- **WHEN** se pide una transición fuera del mapa, como `pendiente → en_transito`
- **THEN** se rechaza con el error de transición no permitida y no se registra ningún evento

### Requirement: Quién hace cada transición
El servidor SHALL permitir cada transición solo al rol responsable: Operaciones hace `pendiente → asignado`, la cancelación, `no_entregado` y el cierre; el conductor, sobre su propio viaje, acepta, rechaza y marca origen, tránsito, destino y entrega; el cliente no hace ninguna. Esto MUST valer también para un `UPDATE` directo de `trips` hecho por un usuario autenticado. El dueño de la base y el rol de servicio, que no tienen usuario, MUST quedar exentos.

#### Scenario: El conductor acepta su viaje
- **WHEN** el conductor asignado pide `asignado → aceptado`
- **THEN** el viaje queda `aceptado` con el conductor como actor del evento

#### Scenario: Conductor ajeno
- **WHEN** un conductor que no es el asignado pide una transición del viaje
- **THEN** se rechaza con `42501` y no cambia nada

#### Scenario: Rol equivocado
- **WHEN** Operaciones pide `aceptado → en_origen`, o el conductor pide `entregado → cerrado`, o el cliente pide cualquier transición
- **THEN** se rechaza con `42501` y no cambia nada

#### Scenario: Actualización directa
- **WHEN** un usuario autenticado cambia `status` con un `UPDATE` directo en lugar de la función
- **THEN** rige la misma matriz de roles, el mismo motivo y la misma incidencia

#### Scenario: Sin usuario
- **WHEN** el dueño de la base o el rol de servicio, sin usuario, cambia el estado de un viaje con una transición del mapa
- **THEN** no se exige rol, motivo ni incidencia y rige solo el mapa de estados

### Requirement: Mapa de transiciones en un solo lugar
La base SHALL definir el mapa de transiciones, con su rol responsable y si exige motivo, en un solo lugar del que lean la validación y la guarda de actor.

#### Scenario: Mismo conjunto de transiciones
- **WHEN** se compara cada par de estados contra el mapa anterior a este cambio
- **THEN** las transiciones permitidas son exactamente las mismas

### Requirement: Motivo obligatorio
La cancelación y el rechazo del conductor MUST llevar un motivo con contenido; el motivo SHALL guardarse en el historial.

#### Scenario: Cancelación con motivo
- **WHEN** Operaciones cancela un viaje con motivo «Cliente desistió»
- **THEN** el evento de cancelación guarda ese motivo

#### Scenario: Cancelación sin motivo
- **WHEN** Operaciones cancela sin motivo, con un motivo vacío o solo con espacios
- **THEN** se rechaza con `LT603` y el viaje no cambia

#### Scenario: Una transición sin motivo
- **WHEN** se hace una transición que no lo exige y no se pasa motivo
- **THEN** el evento queda con motivo nulo

### Requirement: No entregado exige incidencia
Un viaje SHALL pasar a `no_entregado`, por un usuario autenticado, solo si tiene al menos una incidencia registrada.

#### Scenario: Sin incidencia
- **WHEN** Operaciones pide `no_entregado` de un viaje sin incidencias
- **THEN** se rechaza con `LT604` y el viaje no cambia

#### Scenario: Con incidencia
- **WHEN** Operaciones pide `no_entregado` de un viaje `en_transito` o `en_destino` con una incidencia
- **THEN** el viaje queda `no_entregado`

### Requirement: La asignación no pasa por esta función
`transition_trip` SHALL rechazar el destino `asignado` y el rechazo `asignado → pendiente`, que pertenecen a la asignación de conductor y vehículo.

#### Scenario: Pedir asignado
- **WHEN** se llama a la función con destino `asignado`, o con `asignado → pendiente`
- **THEN** falla con `LT602` y no cambia nada

### Requirement: Reintentos sin duplicados
Pedir el estado que el viaje ya tiene SHALL devolver ese estado sin cambiar nada, sin registrar un evento nuevo y sin exigir motivo. Dos transiciones simultáneas del mismo viaje MUST serializarse.

#### Scenario: Reintento
- **WHEN** se repite una transición ya hecha
- **THEN** la función devuelve el estado actual y el historial no cambia

#### Scenario: Dos transiciones a la vez
- **WHEN** el conductor acepta y Operaciones cancela el mismo viaje `asignado` al mismo tiempo
- **THEN** exactamente una se aplica, la otra se rechaza y el historial tiene un solo evento nuevo

