# notification-delivery Specification

## Purpose
TBD - created by archiving change harden-evidence-links-notifications. Update Purpose after archive.
## Requirements
### Requirement: Notificación completa
Una notificación SHALL nacer pendiente y tener destinatario y clave de deduplicación con texto visible, y un viaje salvo que sea una alerta de bodega.

#### Scenario: Estado inicial
- **WHEN** se crea una notificación con otro estado que pendiente
- **THEN** la base la rechaza

#### Scenario: Destinatario o clave en blanco
- **WHEN** se crea una notificación con el destinatario o la clave vacíos o solo con espacios
- **THEN** la base lo rechaza

#### Scenario: Evento de viaje sin viaje
- **WHEN** se crea una notificación de salida, llegada o entrega sin viaje
- **THEN** la base la rechaza

#### Scenario: Alerta de bodega sin viaje
- **WHEN** se crea una alerta de bodega sin viaje
- **THEN** se acepta

#### Scenario: Clave repetida
- **WHEN** se crea una notificación con una clave de deduplicación que ya existe
- **THEN** la base la rechaza

### Requirement: Estado calculado desde los intentos
El estado de una notificación SHALL ser el del último intento registrado, y nadie lo cambia directamente.

#### Scenario: Intento enviado
- **WHEN** se registra un intento enviado
- **THEN** la notificación queda enviada

#### Scenario: Intento fallido
- **WHEN** se registra un intento fallido sobre una notificación pendiente
- **THEN** la notificación queda fallida

#### Scenario: Reintento exitoso
- **WHEN** se registra un intento enviado sobre una notificación fallida
- **THEN** la notificación queda enviada y conserva los dos intentos

#### Scenario: Cambiar el estado a mano
- **WHEN** se intenta actualizar el estado de una notificación directamente
- **THEN** la base lo rechaza

### Requirement: Sin doble envío
Una notificación enviada SHALL rechazar cualquier intento posterior, también si dos intentos llegan a la vez.

#### Scenario: Intento sobre una enviada
- **WHEN** se registra un intento sobre una notificación enviada
- **THEN** la base lo rechaza

#### Scenario: Dos envíos simultáneos
- **WHEN** dos sesiones registran un intento enviado sobre la misma notificación pendiente al mismo tiempo
- **THEN** solo uno queda registrado

### Requirement: Intentos válidos
Un intento SHALL ser enviado o fallido, uno fallido SHALL traer el error con texto, y su fecha SHALL ser la del servidor.

#### Scenario: Intento pendiente
- **WHEN** se registra un intento con estado pendiente
- **THEN** la base lo rechaza

#### Scenario: Fallo sin error
- **WHEN** se registra un intento fallido sin error o con el error en blanco
- **THEN** la base lo rechaza

#### Scenario: Fecha enviada por el cliente
- **WHEN** se registra un intento con una fecha enviada por el cliente
- **THEN** queda guardado con la hora del servidor

### Requirement: Notificaciones permanentes
Una notificación SHALL conservar su destinatario, canal, evento, viaje y clave desde que se crea, y no se borra.

#### Scenario: Editar la identidad
- **WHEN** se intenta cambiar el destinatario, el canal, el evento, el viaje o la clave
- **THEN** la base lo rechaza

#### Scenario: Borrar
- **WHEN** se intenta borrar una notificación
- **THEN** la base lo rechaza

### Requirement: Intentos inmutables
Los intentos SHALL poder insertarse y no modificarse ni borrarse.

#### Scenario: Modificar o borrar
- **WHEN** se intenta modificar o borrar un intento
- **THEN** la base lo rechaza

### Requirement: Datos anteriores
La migración SHALL detenerse, sin aplicar nada, si existen notificaciones o intentos que incumplen estas reglas.

#### Scenario: Base con datos que no cumplen
- **WHEN** se aplica la migración sobre una base con un intento fallido sin error
- **THEN** la migración falla con un mensaje que lo explica

