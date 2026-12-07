## MODIFIED Requirements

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
