# user-authentication Specification

## Purpose
Definir cómo las personas acceden a LogiTrack: invitación, contraseña, inicio y cierre de sesión, y el comportamiento ante fallos del servicio de autenticación.
## Requirements
### Requirement: Inicio de sesión
La aplicación SHALL permitir iniciar sesión con email y contraseña en `/login`.

#### Scenario: Credenciales válidas
- **WHEN** un usuario con contraseña envía credenciales correctas
- **THEN** se crea la sesión en cookies y se le redirige a la portada

#### Scenario: Credenciales inválidas
- **WHEN** el email o la contraseña no son correctos
- **THEN** se muestra un único mensaje genérico que no revela si el email existe

#### Scenario: Campos vacíos
- **WHEN** falta el email o la contraseña
- **THEN** se pide completar los datos y no se llama a Supabase

### Requirement: Cierre de sesión
Un usuario con sesión SHALL poder cerrarla. El cierre MUST terminar solo la sesión de ese dispositivo.

#### Scenario: Cerrar sesión
- **WHEN** el usuario elige cerrar sesión
- **THEN** la sesión se elimina de las cookies y se le redirige a `/login`

#### Scenario: Cookies antiguas
- **WHEN** alguien vuelve a usar las cookies de una sesión cerrada para renovarla
- **THEN** Supabase Auth la rechaza

#### Scenario: Otro dispositivo
- **WHEN** una persona con sesión en dos dispositivos cierra sesión en uno
- **THEN** el otro conserva su sesión

### Requirement: Acceso solo por invitación
Supabase Auth MUST NOT permitir el autorregistro.

#### Scenario: Intento de autorregistro
- **WHEN** alguien intenta registrarse con la key pública
- **THEN** Supabase Auth rechaza la solicitud y no crea el usuario

### Requirement: Aceptación de invitación
La persona invitada SHALL poder crear su contraseña a partir del enlace del correo.

#### Scenario: Enlace válido
- **WHEN** abre el enlace de invitación vigente
- **THEN** obtiene una sesión y llega a la pantalla para crear su contraseña

#### Scenario: Enlace inválido o vencido
- **WHEN** abre un enlace inválido, vencido o ya usado
- **THEN** llega a `/login` con un aviso que indica pedir una nueva invitación

#### Scenario: Contraseña aceptada
- **WHEN** envía dos veces la misma contraseña de al menos 8 caracteres
- **THEN** la contraseña queda guardada y se le redirige a la portada

#### Scenario: Contraseña rechazada
- **WHEN** la contraseña es corta o la confirmación no coincide
- **THEN** se muestra el motivo y la contraseña no cambia

#### Scenario: Sin sesión
- **WHEN** alguien sin sesión abre la pantalla para crear contraseña
- **THEN** se le redirige a `/login`

#### Scenario: Sesión que ya no es reciente
- **WHEN** Supabase exige un inicio de sesión reciente para crear la contraseña
- **THEN** se explica que la contraseña no cambió y se indica pedir ayuda a Operaciones

### Requirement: Cambio de contraseña protegido
Supabase Auth MUST NOT cambiar la contraseña desde una sesión iniciada con contraseña sin recibir la contraseña actual.

#### Scenario: Sesión tomada
- **WHEN** con una sesión iniciada con contraseña se pide una contraseña nueva sin la actual, o con una actual incorrecta
- **THEN** el cambio se rechaza y la contraseña anterior sigue vigente

#### Scenario: Pantalla de invitación con otra sesión
- **WHEN** esa sesión usa la pantalla para crear contraseña
- **THEN** se explica que la pantalla es solo para invitaciones

### Requirement: Cambio de contraseña de una cuenta activa
Un usuario con sesión SHALL poder cambiar su contraseña en `/auth/change-password` indicando la actual.

#### Scenario: Cambio correcto
- **WHEN** indica la contraseña actual y una nueva válida y confirmada
- **THEN** la contraseña cambia, las demás sesiones se revocan y se confirma el cambio

#### Scenario: Cambio rechazado
- **WHEN** en una sesión iniciada con contraseña la actual no es correcta, o la nueva es igual a la anterior
- **THEN** se muestra el motivo y la contraseña no cambia

#### Scenario: Pantalla sin servicio
- **WHEN** no se puede leer el usuario por un fallo del servicio en las pantallas de contraseña
- **THEN** se pide volver a cargar la página y no se redirige a `/login`

#### Scenario: Sesión ya revocada al cerrar
- **WHEN** al cerrar sesión Supabase devuelve un error pero la sesión ya no existe
- **THEN** se redirige a `/login` sin avisar un fallo

### Requirement: Fallos del servicio
La aplicación MUST NOT presentar un fallo del servicio como un error de los datos ingresados.

#### Scenario: Inicio de sesión sin servicio
- **WHEN** Supabase no responde, falla o limita las solicitudes
- **THEN** se pide reintentar sin decir que las credenciales son incorrectas

#### Scenario: Invitación sin servicio
- **WHEN** no se puede validar el enlace por un fallo del servicio
- **THEN** se llega a `/login` con un aviso que pide volver a abrir el mismo enlace

#### Scenario: Cierre de sesión fallido
- **WHEN** Supabase no logra cerrar la sesión y esta sigue en el dispositivo
- **THEN** se avisa que la sesión no se cerró

#### Scenario: Cierre sin confirmación del servicio
- **WHEN** la sesión se quita del dispositivo pero Supabase no puede confirmarlo
- **THEN** se llega a `/login` avisando que no se pudo confirmar con el servicio

#### Scenario: Portada sin servicio
- **WHEN** la portada no puede leer el usuario por un fallo del servicio
- **THEN** avisa el fallo, mantiene la opción de cerrar sesión y no ofrece iniciar sesión

### Requirement: Registro de fallos del servicio
La aplicación SHALL registrar en el servidor cada fallo del servicio de autenticación con la operación, el nombre y el estado del error, y MUST NOT incluir datos personales.

#### Scenario: Fallo registrado
- **WHEN** Supabase no responde, falla o limita las solicitudes
- **THEN** queda un registro con la operación, el nombre y el estado

### Requirement: Redirecciones seguras
La confirmación del enlace MUST NOT redirigir fuera de la aplicación.

#### Scenario: Destino externo
- **WHEN** el enlace incluye un destino en otro dominio
- **THEN** la aplicación lo ignora y usa su destino interno

### Requirement: Renovación de la sesión
La aplicación SHALL renovar en el servidor una sesión cuyo token de acceso venció y MUST guardar la sesión renovada en las cookies. Una respuesta que contiene cookies de sesión MUST NOT poder almacenarse en caché.

#### Scenario: Token vencido con sesión vigente
- **WHEN** una persona abre una página con el token de acceso vencido y la sesión sigue vigente
- **THEN** ve la página sin volver a iniciar sesión y recibe las cookies renovadas

#### Scenario: Visitas siguientes
- **WHEN** vuelve a navegar después de la renovación
- **THEN** usa la sesión renovada

#### Scenario: Sin sesión
- **WHEN** alguien sin sesión abre una página
- **THEN** no se escriben cookies de sesión y la página responde como antes

### Requirement: Sesión vencida o revocada
Cuando Supabase Auth rechaza definitivamente una sesión, la aplicación SHALL eliminarla de las cookies y MUST NOT mostrar un error de aplicación.

#### Scenario: Página protegida
- **WHEN** una persona cuya sesión fue revocada abre una página protegida
- **THEN** llega a `/login` con un aviso de que su sesión terminó

#### Scenario: Acción enviada
- **WHEN** envía un formulario con una sesión revocada
- **THEN** llega a `/login` y no se aplica ningún cambio

#### Scenario: Visitante sin sesión previa
- **WHEN** alguien que nunca inició sesión abre una página protegida
- **THEN** llega a `/login` sin ese aviso

#### Scenario: Falla del servicio
- **WHEN** la sesión no se puede renovar por una falla del servicio
- **THEN** las cookies se conservan y no se informa que la sesión terminó

