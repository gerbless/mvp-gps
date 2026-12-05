## MODIFIED Requirements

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
