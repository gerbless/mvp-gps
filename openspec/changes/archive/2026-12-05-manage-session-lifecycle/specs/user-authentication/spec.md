## ADDED Requirements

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

## MODIFIED Requirements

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
