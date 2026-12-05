## ADDED Requirements

### Requirement: Invitaciones solo desde la aplicación
Las invitaciones SHALL enviarse desde el alta de la aplicación, que MUST exigir un rol antes de crear la cuenta.

#### Scenario: Alta sin rol
- **WHEN** se pide un alta sin rol o con un rol desconocido
- **THEN** no se crea ninguna cuenta ni se envía la invitación

### Requirement: Recuperación de cuentas sin perfil
Una cuenta sin perfil MUST NOT impedir el alta de esa persona cuando nunca fue activada ni está bloqueada. Cada eliminación SHALL quedar registrada sin datos personales.

#### Scenario: Cuenta huérfana
- **WHEN** se da de alta un email cuya cuenta no tiene perfil, nunca fue activada, no está bloqueada y tiene más de 5 minutos
- **THEN** la cuenta se reemplaza, la persona recibe una invitación nueva, queda con el rol elegido y la eliminación queda registrada

#### Scenario: Cuenta reciente
- **WHEN** la cuenta sin perfil tiene 5 minutos o menos
- **THEN** no se modifica y se informa que la cuenta ya existe

#### Scenario: Cuenta activada sin perfil
- **WHEN** la cuenta sin perfil ya fue activada
- **THEN** no se modifica y se informa que existe sin perfil y requiere ayuda del equipo técnico

#### Scenario: Cuenta bloqueada sin perfil
- **WHEN** la cuenta sin perfil tiene un bloqueo vigente
- **THEN** no se modifica y se informa que existe sin perfil y requiere ayuda del equipo técnico

#### Scenario: Datos inválidos
- **WHEN** el alta de una cuenta huérfana tiene datos inválidos
- **THEN** la cuenta no se elimina

## MODIFIED Requirements

### Requirement: Alta con invitación y perfil
Un alta aceptada SHALL crear la cuenta, su perfil con el rol elegido y enviar la invitación para que la persona cree su contraseña. Para un Conductor SHALL crear además su registro de conductor.

#### Scenario: Alta completa
- **WHEN** Operaciones envía un alta válida
- **THEN** la persona recibe la invitación, y al crear su contraseña ve su nombre y rol

#### Scenario: Email ya registrado
- **WHEN** el email ya tiene una cuenta con perfil
- **THEN** no se modifica nada y se informa que la cuenta ya existe
