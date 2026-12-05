## MODIFIED Requirements

### Requirement: Navegación propia de cada rol
Cada área SHALL mostrar su propia navegación, que MUST incluir solo destinos disponibles para ese rol y permitir cerrar sesión.

#### Scenario: Operaciones
- **WHEN** una persona de Operaciones está en su área
- **THEN** la navegación ofrece su inicio, el alta de usuarios, su perfil, cambiar contraseña y cerrar sesión

#### Scenario: Cliente y Conductor
- **WHEN** una persona Cliente o Conductor está en su área
- **THEN** la navegación ofrece su inicio, su perfil, cambiar contraseña y cerrar sesión, sin destinos de otros roles
