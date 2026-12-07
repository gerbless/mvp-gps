# request-list Specification

## Purpose
TBD - created by archiving change view-transport-requests. Update Purpose after archive.
## Requirements
### Requirement: Acceso
El listado SHALL estar disponible para el Cliente en `/cliente/requests` y para Operaciones en `/ops/requests`, y la base SHALL decidir qué solicitudes se ven.

#### Scenario: Persona sin sesión
- **WHEN** alguien sin sesión abre el listado o un detalle
- **THEN** la aplicación lo lleva a iniciar sesión

#### Scenario: Otro rol
- **WHEN** un Conductor abre cualquiera de las pantallas, o un Cliente abre las de Operaciones, o Operaciones abre las del Cliente
- **THEN** la aplicación lo lleva a su inicio

#### Scenario: Cliente solo ve las suyas
- **WHEN** un Cliente abre el listado
- **THEN** ve solo las solicitudes de su organización

#### Scenario: Operaciones ve todas
- **WHEN** Operaciones abre el listado
- **THEN** ve las solicitudes de todos los clientes, con el nombre del cliente en cada una

#### Scenario: Lectura que falla
- **WHEN** no se pueden leer las solicitudes
- **THEN** la pantalla muestra el aviso de servicio no disponible y no una lista vacía

#### Scenario: Enlace de navegación
- **WHEN** un Cliente o Operaciones abre cualquier pantalla de su área
- **THEN** la navegación incluye «Solicitudes»

### Requirement: Listado con estados
El listado SHALL mostrar, por solicitud, la fecha de retiro en hora de Santiago, el origen y el destino, la carga resumida y su estado en español, las más nuevas primero, hasta 100.

#### Scenario: Estados visibles
- **WHEN** hay solicitudes en cada uno de los seis estados
- **THEN** se muestran como Enviada, Aprobada, Rechazada, En ejecución, Completada y Cancelada

#### Scenario: Origen y destino
- **WHEN** un extremo es un sitio guardado
- **THEN** se muestra el nombre del sitio
- **WHEN** un extremo es una dirección escrita
- **THEN** se muestra la dirección

#### Scenario: Hora de Santiago
- **WHEN** una solicitud se retira el `2026-12-10T12:30:00Z`
- **THEN** se muestra como `10-12-2026 09:30`

#### Scenario: Sin solicitudes
- **WHEN** no hay ninguna
- **THEN** la pantalla lo dice y, para el Cliente, ofrece crear una

#### Scenario: Más de cien
- **WHEN** la lectura trae cien solicitudes
- **THEN** la pantalla avisa que muestra las cien más nuevas

#### Scenario: Acceso al detalle
- **WHEN** hay una solicitud en el listado
- **THEN** su fila lleva a su detalle

### Requirement: Filtro por estado
El listado SHALL poder filtrarse por estado con `?estado=`, y un valor que no sea uno de los seis estados SHALL ignorarse.

#### Scenario: Un estado
- **WHEN** se abre el listado con `?estado=aprobada`
- **THEN** la base responde solo las aprobadas y la pantalla marca ese filtro

#### Scenario: Valor desconocido
- **WHEN** se abre con `?estado=cualquiera`
- **THEN** se muestran todas

#### Scenario: Filtro sin resultados
- **WHEN** ninguna solicitud tiene el estado elegido
- **THEN** la pantalla dice que no hay solicitudes con ese estado

### Requirement: Detalle de solo lectura
El detalle SHALL mostrar el estado, el motivo de rechazo cuando lo hay, la decisión cuando la hay (la fecha a todos y quién decidió solo a Operaciones), el viaje cuando lo hay, el cliente (solo a Operaciones), el origen y el destino, la fecha de retiro, la carga, la fecha de creación y los contactos agrupados por rol; y SHALL ofrecer a Operaciones aprobar o rechazar mientras la solicitud esté `enviada`.

#### Scenario: Solicitud rechazada
- **WHEN** la solicitud está rechazada
- **THEN** el detalle muestra su motivo

#### Scenario: Contactos
- **WHEN** la solicitud tiene responsables y avisos
- **THEN** el detalle los muestra agrupados en responsable de origen, responsable de destino y avisos, con nombre y teléfono

#### Scenario: Decisión visible para el Cliente
- **WHEN** la solicitud fue decidida el `2026-12-10T12:30:00Z`
- **THEN** el Cliente ve en «Decidida» la fecha `10-12-2026 09:30` y no ve quién decidió

#### Scenario: Decisión visible para Operaciones
- **WHEN** la solicitud fue decidida por una persona
- **THEN** Operaciones ve la fecha y el nombre de quien decidió

#### Scenario: Solicitud decidida antes del registro
- **WHEN** la solicitud no tiene fecha de decisión
- **THEN** el detalle no muestra la línea de decisión

#### Scenario: Viaje de la solicitud
- **WHEN** la solicitud aprobada tiene el viaje `V-0001` pendiente
- **THEN** el detalle muestra «V-0001 · Pendiente» en la línea «Viaje», a Operaciones y al Cliente dueño

#### Scenario: Sin viaje
- **WHEN** la solicitud no tiene viaje
- **THEN** el detalle no muestra la línea «Viaje»

#### Scenario: Controles de decisión
- **WHEN** Operaciones abre una solicitud `enviada`
- **THEN** ve el botón «Aprobar» y el formulario «Rechazar» con el motivo
- **WHEN** abre una solicitud en otro estado
- **THEN** no ve controles de decisión

#### Scenario: El Cliente no decide
- **WHEN** un Cliente abre el detalle de una solicitud `enviada`
- **THEN** no ve controles de decisión

#### Scenario: No existe o no se ve
- **WHEN** el id no es un UUID, no existe o pertenece a otra organización
- **THEN** la pantalla responde «no encontrada»

#### Scenario: Lectura que falla
- **WHEN** no se puede leer la solicitud
- **THEN** la pantalla muestra el aviso de servicio no disponible

