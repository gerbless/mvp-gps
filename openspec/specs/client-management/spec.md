# client-management Specification

## Purpose
TBD - created by archiving change manage-clients-and-sites. Update Purpose after archive.
## Requirements
### Requirement: Acceso solo para Operaciones
Las pantallas de clientes y sitios SHALL estar disponibles solo para Operaciones, y la base SHALL decidir el acceso a los datos.

#### Scenario: Persona sin sesión
- **WHEN** alguien sin sesión abre `/ops/clients`
- **THEN** la aplicación lo lleva a iniciar sesión

#### Scenario: Cliente o Conductor
- **WHEN** un Cliente o un Conductor abre `/ops/clients`
- **THEN** la aplicación lo lleva a su inicio

#### Scenario: Escritura sin permiso
- **WHEN** una sesión que no es de Operaciones intenta crear o editar un cliente o un sitio
- **THEN** la base lo rechaza y se informa que no tiene permiso

#### Scenario: Enlace de navegación
- **WHEN** Operaciones abre cualquier pantalla de su área
- **THEN** la navegación incluye un enlace «Clientes»

### Requirement: Listado de clientes
Operaciones SHALL ver los clientes ordenados por nombre, con su RUT formateado, y llegar desde cada uno a su detalle.

#### Scenario: Lista con clientes
- **WHEN** Operaciones abre `/ops/clients`
- **THEN** ve cada cliente con su nombre y su RUT con puntos, en orden alfabético

#### Scenario: Sin clientes
- **WHEN** no existe ningún cliente
- **THEN** la pantalla lo dice e invita a crear el primero

#### Scenario: Servicio no disponible
- **WHEN** no se pueden leer los datos
- **THEN** se muestra el aviso de servicio no disponible y no una lista vacía

### Requirement: Alta de cliente
Operaciones SHALL crear un cliente con nombre y RUT, y la pantalla SHALL indicar qué dato corregir conservando lo escrito.

#### Scenario: Alta correcta
- **WHEN** Operaciones envía un nombre y un RUT válido
- **THEN** el cliente aparece en la lista con su RUT en forma canónica

#### Scenario: RUT inválido o vacío
- **WHEN** el RUT es inválido o está vacío
- **THEN** no se crea nada, se indica el error en el RUT y se conserva lo escrito

#### Scenario: Nombre en blanco
- **WHEN** el nombre solo tiene espacios
- **THEN** no se crea nada y se pide el nombre

#### Scenario: Organización repetida
- **WHEN** el nombre solo difiere de un cliente existente en mayúsculas o espaciado
- **THEN** no se crea nada y se informa que esa organización ya existe

### Requirement: Edición de cliente
Operaciones SHALL poder cambiar el nombre y el RUT de un cliente con las mismas reglas del alta.

#### Scenario: Edición correcta
- **WHEN** Operaciones cambia el nombre o el RUT por valores válidos
- **THEN** los cambios se guardan y se confirma

#### Scenario: Edición inválida
- **WHEN** el nuevo valor es inválido o repite otra organización
- **THEN** no se cambia nada y se indica el dato a corregir

#### Scenario: Cliente inexistente
- **WHEN** Operaciones abre el detalle de un identificador que no existe o no es válido
- **THEN** la aplicación muestra que ese cliente no existe

### Requirement: Sitios de un cliente
Operaciones SHALL ver, crear y editar los sitios de un cliente con nombre, dirección y coordenadas opcionales.

#### Scenario: Lista de sitios
- **WHEN** Operaciones abre el detalle de un cliente
- **THEN** ve sus sitios ordenados por nombre, y solo los de ese cliente

#### Scenario: Alta de sitio
- **WHEN** Operaciones envía un nombre y, opcionalmente, dirección y coordenadas
- **THEN** el sitio queda asociado a ese cliente y aparece en su lista

#### Scenario: Nombre en blanco
- **WHEN** el nombre del sitio solo tiene espacios
- **THEN** no se crea nada y se pide el nombre

#### Scenario: Coordenadas incompletas o fuera de rango
- **WHEN** se envía una sola coordenada, o latitud fuera de -90 a 90 o longitud fuera de -180 a 180
- **THEN** no se guarda nada y se indica que las coordenadas son inválidas

#### Scenario: Edición de sitio
- **WHEN** Operaciones cambia el nombre, la dirección o las coordenadas por valores válidos
- **THEN** se guardan y el sitio sigue siendo del mismo cliente

#### Scenario: Sitio de otro cliente
- **WHEN** Operaciones abre un sitio bajo la ruta de un cliente al que no pertenece
- **THEN** la aplicación muestra que ese sitio no existe

