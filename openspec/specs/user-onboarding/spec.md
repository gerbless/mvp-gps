# user-onboarding Specification

## Purpose
Define cómo Operaciones da de alta usuarios: quién puede hacerlo, qué datos se exigen, la invitación y la creación del perfil, y qué ocurre cuando el alta falla.
## Requirements
### Requirement: Alta reservada a Operaciones
El sistema SHALL permitir dar de alta usuarios solo a una persona con perfil activo de Operaciones, y MUST comprobarlo en el servidor.

#### Scenario: Operaciones abre el alta
- **WHEN** una persona activa de Operaciones está en su área
- **THEN** la navegación le ofrece el enlace al alta de usuarios

#### Scenario: Otra persona intenta abrir la pantalla
- **WHEN** una persona sin sesión, sin perfil, desactivada o con otro rol abre la pantalla de alta
- **THEN** es enviada fuera de ella sin ver el formulario

#### Scenario: Petición directa sin permiso
- **WHEN** alguien sin ese permiso llama al servicio de alta sin pasar por la pantalla
- **THEN** el servidor la rechaza sin crear cuentas ni datos

### Requirement: Datos obligatorios
El servidor MUST validar el alta antes de crear nada y la pantalla SHALL indicar qué dato corregir conservando lo escrito.

#### Scenario: Faltan datos comunes
- **WHEN** falta el email, el nombre o el rol, o el email no tiene formato válido
- **THEN** no se crea nada y se indica el dato que falta o está mal

#### Scenario: Cliente sin organización
- **WHEN** se da de alta un Cliente sin elegir ni crear una organización
- **THEN** no se crea nada y se pide la organización

#### Scenario: Organización repetida
- **WHEN** se intenta crear una organización cuyo nombre solo difiere de una existente en mayúsculas o espaciado
- **THEN** no se envía la invitación ni se crea nada, y se pide elegir la existente

#### Scenario: Organización nueva sin RUT o con RUT inválido
- **WHEN** se da de alta un Cliente con una organización nueva sin RUT, o con un RUT que no es válido
- **THEN** no se crea nada, no se envía la invitación y se pide corregir el RUT

#### Scenario: Organización nueva con RUT válido
- **WHEN** se da de alta un Cliente con una organización nueva y un RUT válido escrito con puntos
- **THEN** la organización se crea con el RUT en su forma canónica

#### Scenario: Conductor sin teléfono
- **WHEN** se da de alta un Conductor sin teléfono o con un teléfono que no está en formato internacional
- **THEN** no se crea nada y se pide el teléfono

### Requirement: Alta con invitación y perfil
Un alta aceptada SHALL crear la cuenta, su perfil con el rol elegido y enviar la invitación para que la persona cree su contraseña. Para un Conductor SHALL crear además su registro de conductor.

#### Scenario: Alta completa
- **WHEN** Operaciones envía un alta válida
- **THEN** la persona recibe la invitación, y al crear su contraseña ve su nombre y rol

#### Scenario: Email ya registrado
- **WHEN** el email ya tiene una cuenta con perfil
- **THEN** no se modifica nada y se informa que la cuenta ya existe

### Requirement: Sin altas a medias
El sistema MUST NOT dejar una cuenta sin perfil como resultado de un alta fallida desde la aplicación.

#### Scenario: Falla la creación del perfil
- **WHEN** la invitación se emite pero el perfil no puede crearse
- **THEN** la cuenta recién creada se elimina, no queda organización nueva y se informa que se puede reintentar

#### Scenario: Invitación sin respuesta clara
- **WHEN** la invitación falla sin confirmar si la cuenta se creó
- **THEN** una cuenta que haya quedado sin perfil se elimina, o se informa un alta incompleta si no se puede eliminar

#### Scenario: Altas simultáneas del mismo email
- **WHEN** un alta falla mientras otra del mismo email ya creó el perfil
- **THEN** la cuenta y su perfil se conservan

#### Scenario: Invitación fallida mientras otra crea la cuenta
- **WHEN** la invitación de un alta falla y la cuenta del email fue creada por otra alta simultánea
- **THEN** esa cuenta no se elimina y la otra alta puede completarse

#### Scenario: Servicio no disponible
- **WHEN** el alta no puede completarse por una falla del servicio
- **THEN** la pantalla lo informa como falla del servicio y no como un dato incorrecto, y el servidor deja registro sin datos personales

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

