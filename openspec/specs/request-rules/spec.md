# request-rules Specification

## Purpose
TBD - created by archiving change harden-requests-and-trips. Update Purpose after archive.
## Requirements
### Requirement: Motivo de rechazo
Una solicitud rechazada SHALL tener un motivo con texto visible.

#### Scenario: Rechazar sin motivo
- **WHEN** una solicitud pasa a rechazada sin motivo o con el motivo en blanco
- **THEN** la base lo rechaza

#### Scenario: Rechazar con motivo
- **WHEN** una solicitud pasa a rechazada con un motivo
- **THEN** el cambio se acepta

#### Scenario: Otros estados
- **WHEN** una solicitud en otro estado no tiene motivo
- **THEN** el cambio se acepta

### Requirement: Contactos completos
Un contacto de solicitud SHALL tener nombre y teléfono con al menos un carácter visible.

#### Scenario: Nombre o teléfono en blanco
- **WHEN** se crea o modifica un contacto con el nombre o el teléfono vacío o solo con espacios
- **THEN** la base lo rechaza

### Requirement: Datos anteriores
La migración SHALL detenerse, sin aplicar nada, si existen solicitudes rechazadas sin motivo o contactos en blanco.

#### Scenario: Base con datos que no cumplen
- **WHEN** se aplica la migración sobre una base con una solicitud rechazada sin motivo
- **THEN** la migración falla con un mensaje que lo explica

### Requirement: Creación atómica de una solicitud
La base SHALL ofrecer una función que cree una solicitud y sus contactos en una sola operación, con los permisos de quien la llama, y que no deje una solicitud sin sus contactos.

#### Scenario: Un Cliente crea una solicitud
- **WHEN** un Cliente llama a la función con datos válidos
- **THEN** se crea una solicitud `enviada` de su organización, firmada por él, con todos sus contactos, y la función devuelve su id

#### Scenario: Operaciones crea para un cliente
- **WHEN** Operaciones llama a la función indicando un cliente existente
- **THEN** se crea la solicitud de ese cliente, firmada por Operaciones, con todos sus contactos

#### Scenario: Cliente de Operaciones faltante
- **WHEN** Operaciones llama sin cliente o con un cliente que no existe
- **THEN** la base lo rechaza y no se crea nada

#### Scenario: Cliente ajeno
- **WHEN** un Cliente indica la organización de otro cliente
- **THEN** la base lo rechaza y no se crea nada

#### Scenario: Otros roles
- **WHEN** un Conductor o una persona sin sesión llama a la función
- **THEN** la base lo rechaza y no se crea nada

#### Scenario: Falla a medias
- **WHEN** un contacto no cumple las reglas
- **THEN** no queda ni la solicitud ni ningún contacto

### Requirement: Origen y destino
Cada extremo de una solicitud nueva SHALL tener un sitio guardado del mismo cliente o una dirección de hasta 200 caracteres visibles, y no ambos ni ninguno.

#### Scenario: Sitio guardado
- **WHEN** el origen es un sitio del cliente y no hay dirección
- **THEN** se acepta

#### Scenario: Dirección nueva
- **WHEN** el destino es una dirección y no hay sitio
- **THEN** se acepta

#### Scenario: Sitio y dirección a la vez, o ninguno
- **WHEN** un extremo trae ambos o ninguno, o una dirección en blanco o demasiado larga
- **THEN** la base lo rechaza

#### Scenario: Sitio de otro cliente
- **WHEN** un extremo es un sitio que pertenece a otro cliente
- **THEN** la base lo rechaza, también cuando lo envía Operaciones

### Requirement: Fecha de retiro y carga
Una solicitud nueva SHALL tener una fecha de retiro futura y una descripción de carga de 1 a 1000 caracteres visibles.

#### Scenario: Fecha pasada
- **WHEN** la fecha de retiro ya pasó
- **THEN** la base lo rechaza

#### Scenario: Carga en blanco o demasiado larga
- **WHEN** la descripción está vacía, solo con espacios o pasa de 1000 caracteres
- **THEN** la base lo rechaza

### Requirement: Contactos de una solicitud nueva
Una solicitud nueva SHALL tener exactamente un responsable de origen, uno de destino y de uno a cinco contactos de aviso, cada uno con nombre de hasta 120 caracteres visibles y teléfono en formato internacional.

#### Scenario: Sin aviso
- **WHEN** no hay ningún contacto de aviso
- **THEN** la base lo rechaza

#### Scenario: Más de cinco avisos
- **WHEN** hay seis contactos de aviso
- **THEN** la base lo rechaza

#### Scenario: Responsable ausente o repetido
- **WHEN** falta el responsable de origen o de destino, o hay dos del mismo
- **THEN** la base lo rechaza

#### Scenario: Teléfono sin formato internacional
- **WHEN** un contacto trae un teléfono que no es `+` y de 8 a 15 dígitos
- **THEN** la base lo rechaza

### Requirement: Reintentos sin duplicar
La función SHALL aceptar una clave de creación y devolver la solicitud ya creada con esa clave por la misma persona, sin crear ni cambiar nada.

#### Scenario: Mismo intento repetido
- **WHEN** se repite la llamada con la misma clave de la misma persona
- **THEN** devuelve el id de la solicitud original y no hay una segunda solicitud ni contactos repetidos

#### Scenario: Misma clave de otra persona
- **WHEN** otra persona usa la misma clave
- **THEN** se crea su propia solicitud

#### Scenario: Intentos simultáneos
- **WHEN** llegan dos llamadas a la vez con la misma clave
- **THEN** queda una sola solicitud y las dos reciben el mismo id

#### Scenario: Solicitudes anteriores
- **WHEN** existen solicitudes sin clave de creación
- **THEN** siguen válidas y no se ven afectadas

