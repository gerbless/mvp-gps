# evidence-links Specification

## Purpose
TBD - created by archiving change harden-evidence-links-notifications. Update Purpose after archive.
## Requirements
### Requirement: Hash del token
El enlace SHALL guardar solo el hash del token, con forma de SHA-256: 64 caracteres hexadecimales en minúscula, y no se repite.

#### Scenario: Hash con otra forma
- **WHEN** se crea un enlace con un valor que no es un SHA-256 en hexadecimal
- **THEN** la base lo rechaza

#### Scenario: Hash repetido
- **WHEN** se crea un enlace con un hash que ya existe
- **THEN** la base lo rechaza

### Requirement: Vigencia del enlace
La vigencia de un enlace SHALL terminar después de su creación.

#### Scenario: Vigencia ya vencida
- **WHEN** se crea un enlace cuya fecha de vencimiento es anterior o igual a su creación
- **THEN** la base lo rechaza

#### Scenario: Fecha de creación
- **WHEN** se crea un enlace con una fecha de creación enviada por el cliente
- **THEN** queda guardada con la hora del servidor

### Requirement: Un enlace solo se revoca
Una vez creado, un enlace SHALL poder revocarse una sola vez y no modificarse de ningún otro modo.

#### Scenario: Revocar
- **WHEN** se revoca un enlace vigente
- **THEN** queda con la fecha de revocación del servidor

#### Scenario: Deshacer la revocación
- **WHEN** se intenta quitar o cambiar la fecha de revocación de un enlace revocado
- **THEN** la base lo rechaza

#### Scenario: Alargar la vigencia o cambiar datos
- **WHEN** se intenta cambiar el vencimiento, el hash o el viaje de un enlace
- **THEN** la base lo rechaza

#### Scenario: Borrar un enlace
- **WHEN** se intenta borrar un enlace
- **THEN** la base lo rechaza

### Requirement: Accesos inmutables
Los accesos a un enlace SHALL poder insertarse y no modificarse ni borrarse.

#### Scenario: Modificar o borrar
- **WHEN** se intenta modificar o borrar un acceso
- **THEN** la base lo rechaza

### Requirement: Datos anteriores
La migración SHALL detenerse, sin aplicar nada, si existen enlaces con un hash que no tiene la forma exigida o con un vencimiento que no es posterior a su creación.

#### Scenario: Base con datos que no cumplen
- **WHEN** se aplica la migración sobre una base con un enlace de hash inválido
- **THEN** la migración falla con un mensaje que lo explica

