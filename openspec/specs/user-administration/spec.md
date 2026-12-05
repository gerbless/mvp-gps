# user-administration Specification

## Purpose
Define cómo Operaciones administra las cuentas existentes: lista, edición, desactivación, reactivación y reenvío del acceso.
## Requirements
### Requirement: Administración reservada a Operaciones
Listar, editar, desactivar, reactivar y reinvitar SHALL estar permitido solo a un perfil `operaciones` activo, y MUST autorizarse en el servidor. La API MUST NOT permitir escribir perfiles ajenos directamente.

#### Scenario: Persona sin permiso
- **WHEN** una persona anónima, desactivada, `cliente` o `conductor` intenta una de estas acciones
- **THEN** se rechaza sin cambiar nada ni enviar correos

#### Scenario: Escritura directa
- **WHEN** Operaciones intenta modificar o borrar un perfil ajeno directamente por la API
- **THEN** el perfil no cambia

### Requirement: Lista de usuarios
Operaciones SHALL ver cada usuario con nombre, email, rol, organización y estado: invitado, activo o desactivado.

#### Scenario: Estados
- **WHEN** Operaciones abre la lista
- **THEN** quien no creó su contraseña figura como invitado, quien la creó como activo y quien está desactivado como desactivado

### Requirement: Edición de datos básicos
Operaciones SHALL editar nombre, teléfono y, para un `cliente`, su organización existente, respetando las reglas de cada rol. El email y el rol MUST NOT cambiar.

#### Scenario: Edición válida
- **WHEN** Operaciones guarda datos válidos
- **THEN** el usuario queda con los datos nuevos

#### Scenario: Datos inválidos
- **WHEN** falta el nombre, un Conductor queda sin teléfono, el teléfono no está en formato internacional o un Cliente queda sin organización existente
- **THEN** no se guarda nada y la pantalla indica el motivo

### Requirement: Desactivar y reactivar
Operaciones SHALL desactivar y reactivar cuentas. Una cuenta desactivada MUST NOT tener permisos.

#### Scenario: Desactivación
- **WHEN** Operaciones desactiva una cuenta con sesión abierta
- **THEN** esa persona deja de tener permisos y ve que su cuenta está desactivada

#### Scenario: Reactivación
- **WHEN** Operaciones reactiva la cuenta
- **THEN** la persona recupera los permisos de su rol

### Requirement: Siempre queda una cuenta de Operaciones
El sistema MUST NOT quedarse sin un perfil `operaciones` activo que pueda ingresar: contraseña creada, email confirmado y cuenta sin eliminar ni bloquear.

#### Scenario: Última cuenta
- **WHEN** se intenta desactivar la única cuenta de Operaciones activa que puede ingresar, incluso la propia
- **THEN** se rechaza y la pantalla indica el motivo

#### Scenario: Eliminación o bloqueo en Auth
- **WHEN** se intenta eliminar (también con borrado lógico) o bloquear esa única cuenta desde la administración de Auth
- **THEN** se rechaza y la cuenta no cambia

#### Scenario: Desactivaciones simultáneas
- **WHEN** las dos últimas cuentas de Operaciones se desactivan a la vez
- **THEN** una de las dos se rechaza

### Requirement: Reenvío de invitación
Operaciones SHALL reenviar el acceso a un usuario activo en el sistema que todavía no creó su contraseña.

#### Scenario: Invitación pendiente
- **WHEN** Operaciones reenvía la invitación a quien no abrió su enlace
- **THEN** la persona recibe un enlace nuevo con el que crea su contraseña

#### Scenario: Enlace ya abierto
- **WHEN** el enlace anterior se abrió pero la persona no creó su contraseña
- **THEN** recibe un enlace nuevo con el que la crea

#### Scenario: Recuperación no ofrecida
- **WHEN** quien ya eligió su contraseña abre en la aplicación un enlace para crearla
- **THEN** no queda con sesión iniciada y ve que el enlace no es válido

#### Scenario: Cuenta no reinvitable
- **WHEN** la cuenta ya tiene contraseña o está desactivada
- **THEN** no se envía ningún correo

