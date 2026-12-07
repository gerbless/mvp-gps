# trip-exceptions Specification

## Purpose
TBD - created by archiving change harden-trip-rules. Update Purpose after archive.
## Requirements
### Requirement: Una excepción declara su regla
Toda excepción de viaje SHALL declarar la regla que libera, `salida` o `entrega`, y solo libera esa regla.

#### Scenario: Regla desconocida
- **WHEN** se crea una excepción sin regla o con una regla distinta de `salida` y `entrega`
- **THEN** la base lo rechaza

#### Scenario: Excepción de entrega
- **WHEN** un viaje `en_destino` sin documento firmado pasa a `entregado` con una excepción de `entrega`
- **THEN** se acepta

#### Scenario: Excepción de salida para entregar
- **WHEN** un viaje `en_destino` sin documento firmado pasa a `entregado` con una excepción de `salida`
- **THEN** la base lo rechaza

### Requirement: Una excepción tiene motivo y autor válidos
El motivo SHALL tener texto y el autor SHALL ser un perfil activo de Operaciones; con una sesión, el autor SHALL ser la propia persona.

#### Scenario: Motivo en blanco
- **WHEN** se crea una excepción con un motivo vacío o de solo espacios
- **THEN** la base lo rechaza

#### Scenario: Autor que no es de Operaciones
- **WHEN** se crea una excepción cuyo autor es un conductor o un cliente
- **THEN** la base lo rechaza

#### Scenario: Autor desactivado
- **WHEN** se crea una excepción cuyo autor es un perfil de Operaciones desactivado
- **THEN** la base lo rechaza

#### Scenario: Autoría de otra persona
- **WHEN** Operaciones, con su sesión, crea una excepción a nombre de otra persona de Operaciones
- **THEN** la base lo rechaza

#### Scenario: Excepción válida
- **WHEN** Operaciones, con su sesión, crea una excepción con motivo y a su propio nombre
- **THEN** se acepta, con la fecha fijada por el servidor

### Requirement: Una excepción es inmutable
Una excepción SHALL poder consultarse siempre que exista y no SHALL poder modificarse ni borrarse.

#### Scenario: Modificar
- **WHEN** se actualiza una excepción, también por el dueño de la base
- **THEN** la base lo rechaza

#### Scenario: Borrar
- **WHEN** se borra una excepción, también por el dueño de la base
- **THEN** la base lo rechaza

### Requirement: Quién consulta las excepciones
`trip_has_exception` SHALL responder solo a Operaciones y al servidor.

#### Scenario: Anónimo
- **WHEN** un usuario anónimo llama a la función
- **THEN** la base le niega el permiso

#### Scenario: Cliente o conductor
- **WHEN** un cliente o un conductor llama a la función
- **THEN** recibe falso, aunque exista una excepción del viaje

### Requirement: Excepciones existentes al actualizar
La migración SHALL detenerse si hay excepciones sin una regla declarada.

#### Scenario: Excepciones previas
- **WHEN** se aplica la migración sobre una base con filas en `trip_exceptions`
- **THEN** se detiene con un mensaje que pide decidir a mano qué regla libera cada una, y no cambia nada

### Requirement: Operaciones autoriza una excepción
La función `authorize_exception(viaje, regla, motivo)` SHALL registrar una excepción de la regla `salida` o `entrega` con su motivo, el autor (quien llama) y la hora del servidor. Solo Operaciones activa la ejecuta; los demás roles y las llamadas sin sesión MUST recibir `42501`. MUST rechazar con `LT801` un viaje inexistente, con `LT802` uno cerrado, cancelado o rechazado, con `LT804` una regla desconocida y con `LT316` un motivo vacío.

#### Scenario: Autorizar una excepción de entrega
- **WHEN** Operaciones autoriza la excepción `entrega` con un motivo en un viaje en curso
- **THEN** queda registrada con su autor, su motivo y su fecha, y libera la entrega de ese viaje y no la salida

#### Scenario: Sin motivo
- **WHEN** se autoriza una excepción con el motivo vacío
- **THEN** la base responde `LT316` y no guarda nada

#### Scenario: Regla desconocida
- **WHEN** se autoriza una excepción de una regla que no es `salida` ni `entrega`
- **THEN** la base responde `LT804`

#### Scenario: Quien no es Operaciones
- **WHEN** un conductor, un cliente o una llamada sin sesión intenta autorizar
- **THEN** la base responde `42501`

#### Scenario: Viaje cerrado
- **WHEN** se autoriza una excepción en un viaje cerrado
- **THEN** la base responde `LT802`

### Requirement: Una excepción por viaje y regla
Un viaje SHALL tener a lo más una excepción por regla. Autorizar de nuevo la misma regla MUST devolver la ya registrada sin crear otra ni cambiar su motivo, también cuando dos llamadas llegan a la vez. Las excepciones MUST seguir siendo de solo agregar y no se escriben por la API fuera de la función.

#### Scenario: Reintento
- **WHEN** Operaciones autoriza otra vez la misma regla del mismo viaje, con otro motivo
- **THEN** la función devuelve la excepción original y el motivo queda el primero

#### Scenario: Dos llamadas a la vez
- **WHEN** dos sesiones autorizan la misma regla del mismo viaje al mismo tiempo
- **THEN** queda una sola excepción

#### Scenario: Escritura directa
- **WHEN** Operaciones intenta insertar, cambiar o borrar una excepción directamente por la API
- **THEN** la base lo rechaza

### Requirement: El viaje refleja la excepción
El detalle del viaje SHALL mostrar las excepciones autorizadas (regla, motivo, autor y hora), indicar en la cabecera cuáles están vigentes y mostrarlas también, junto con las incidencias, en la cronología ordenada por hora con los cambios de estado. Cada lectura MUST fallar por separado diciéndolo, sin ocultar el resto.

#### Scenario: Una excepción en la cronología
- **WHEN** Operaciones autorizó una excepción entre dos cambios de estado
- **THEN** la cronología la muestra entre ambos, por su hora

#### Scenario: Cabecera
- **WHEN** el viaje tiene una excepción de entrega
- **THEN** la cabecera indica que hay una excepción de entrega vigente

#### Scenario: Lectura fallida
- **WHEN** no se pueden leer las excepciones
- **THEN** su sección lo dice y el resto del detalle se muestra

