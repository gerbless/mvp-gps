# role-navigation Specification

## Purpose
Define qué área ve cada rol, cómo se protege cada página, cómo la portada reparte a las personas y qué ofrece la navegación de cada una.
## Requirements
### Requirement: Acceso a cada área según el rol
La aplicación MUST comprobar en el servidor, en cada página de `/ops`, `/cliente` y `/conductor`, que la persona tiene un perfil activo con el rol del área antes de mostrar su contenido.

#### Scenario: Rol correcto
- **WHEN** una persona con perfil activo abre una página de su área
- **THEN** la ve

#### Scenario: Sin sesión
- **WHEN** alguien sin sesión abre una página de cualquier área
- **THEN** se le redirige a `/login`

#### Scenario: Otro rol
- **WHEN** una persona abre una página del área de otro rol
- **THEN** no ve su contenido y llega a la suya

#### Scenario: Sin rol vigente
- **WHEN** una persona sin perfil o desactivada abre una página de un área
- **THEN** llega a la portada, que le explica el motivo

#### Scenario: Servicio no disponible
- **WHEN** no se puede leer el usuario o su perfil por un fallo del servicio
- **THEN** se pide volver a cargar la página, sin redirigir a `/login` ni mostrar el contenido

### Requirement: Reparto desde la portada
La portada SHALL llevar a cada persona con perfil activo al inicio del área de su rol.

#### Scenario: Inicio de sesión
- **WHEN** una persona con perfil activo inicia sesión
- **THEN** llega al inicio de su área y ve su nombre y rol

#### Scenario: Aviso pendiente
- **WHEN** llega a la portada tras cambiar la contraseña o tras un cierre de sesión fallido
- **THEN** el mismo aviso se muestra en el inicio de su área

#### Scenario: Sin rol vigente
- **WHEN** una persona sin perfil, desactivada o cuyo perfil no se puede leer abre la portada
- **THEN** permanece en ella con el aviso correspondiente y puede cerrar sesión

### Requirement: Navegación propia de cada rol
Cada área SHALL mostrar su propia navegación, que MUST incluir solo destinos disponibles para ese rol y permitir cerrar sesión.

#### Scenario: Operaciones
- **WHEN** una persona de Operaciones está en su área
- **THEN** la navegación ofrece su inicio, el alta de usuarios, su perfil, cambiar contraseña y cerrar sesión

#### Scenario: Cliente y Conductor
- **WHEN** una persona Cliente o Conductor está en su área
- **THEN** la navegación ofrece su inicio, su perfil, cambiar contraseña y cerrar sesión, sin destinos de otros roles

