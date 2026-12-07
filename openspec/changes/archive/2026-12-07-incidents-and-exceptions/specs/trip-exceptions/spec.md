## ADDED Requirements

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
