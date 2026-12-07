# request-form Specification

## Purpose
TBD - created by archiving change create-transport-request. Update Purpose after archive.
## Requirements
### Requirement: Acceso
El formulario de nueva solicitud SHALL estar disponible para el Cliente en `/cliente/requests/new` y para Operaciones en `/ops/requests/new`, y la base SHALL decidir el acceso a los datos y a la creación.

#### Scenario: Persona sin sesión
- **WHEN** alguien sin sesión abre cualquiera de las dos direcciones
- **THEN** la aplicación lo lleva a iniciar sesión

#### Scenario: Otro rol
- **WHEN** un Conductor abre cualquiera de las dos, o un Cliente abre la de Operaciones, o Operaciones abre la del Cliente
- **THEN** la aplicación lo lleva a su inicio

#### Scenario: Enlaces de navegación
- **WHEN** un Cliente o Operaciones abre cualquier pantalla de su área
- **THEN** la navegación incluye «Solicitudes» y «Nueva solicitud»

#### Scenario: Lectura que falla
- **WHEN** no se pueden leer los sitios o los clientes
- **THEN** la pantalla muestra el aviso de servicio no disponible y no un formulario incompleto

### Requirement: Campos del formulario
El formulario SHALL pedir origen, destino, fecha y hora de retiro, descripción de carga, responsable de origen, responsable de destino y de uno a cinco contactos de aviso, y SHALL poder usarse cómodamente desde un teléfono.

#### Scenario: Cliente
- **WHEN** un Cliente abre el formulario
- **THEN** ve los sitios guardados de su organización para elegir origen y destino y no ve selector de cliente

#### Scenario: Operaciones elige el cliente
- **WHEN** Operaciones abre el formulario
- **THEN** elige primero el cliente y solo se ofrecen los sitios de ese cliente

#### Scenario: Sitio guardado o dirección nueva
- **WHEN** la persona elige el origen o el destino
- **THEN** puede elegir un sitio guardado o escribir otra dirección, y solo se usa lo que eligió

#### Scenario: Contactos de aviso
- **WHEN** la persona agrega o quita contactos de aviso
- **THEN** el formulario muestra entre 1 y 5 filas, y no permite quitar el último ni agregar un sexto

#### Scenario: Pensado para el teléfono
- **WHEN** se abre en una pantalla estrecha
- **THEN** los campos van en una sola columna, con controles de tamaño táctil y teclado numérico en los teléfonos

### Requirement: Validación y mensajes
La acción SHALL validar los campos obligatorios en el servidor, indicar con un mensaje claro qué corregir y conservar lo escrito, mientras el navegador marca los obligatorios y el formato.

#### Scenario: Campos obligatorios
- **WHEN** falta el origen o el destino, la fecha, la carga, un responsable o el primer aviso
- **THEN** no se crea nada y el mensaje dice qué dato falta, sin perder lo demás

#### Scenario: Fecha pasada o inexistente
- **WHEN** la fecha es anterior a ahora, no es una fecha válida o cae en la hora que no existe por el cambio de horario
- **THEN** no se crea nada y se pide una fecha de retiro futura

#### Scenario: Teléfono
- **WHEN** un teléfono se escribe como `9 1234 5678`
- **THEN** se envía como `+56912345678`; si no se reconoce, se rechaza con el mensaje de formato y se conserva lo escrito

#### Scenario: Respuestas de la base
- **WHEN** la base rechaza por permiso, sitio ajeno, cliente inexistente o sesión vencida
- **THEN** la pantalla lo explica sin revelar el detalle de la base

### Requirement: Hora de Santiago
La fecha y hora de retiro SHALL escribirse en horario de Santiago y guardarse como instante en UTC.

#### Scenario: Horario de verano e invierno
- **WHEN** se escribe `2026-12-10T09:30` y `2026-07-10T09:30`
- **THEN** se guardan los instantes que corresponden a las 09:30 de Santiago en cada fecha

#### Scenario: Hora que no existe
- **WHEN** se escribe una hora que el cambio de horario omite
- **THEN** se rechaza como fecha inválida

#### Scenario: Hora repetida
- **WHEN** se escribe una hora que ocurre dos veces por el cambio de horario
- **THEN** se toma la primera

### Requirement: Envío sin duplicados
El formulario SHALL llevar una clave de creación, bloquear el botón mientras envía y no crear dos solicitudes por un doble toque o un reintento.

#### Scenario: Doble toque
- **WHEN** la persona toca dos veces «Enviar solicitud»
- **THEN** queda una sola solicitud

#### Scenario: Envío correcto
- **WHEN** la solicitud se crea
- **THEN** la pantalla confirma «Solicitud enviada.» y deja el formulario vacío con una clave nueva

