## MODIFIED Requirements

### Requirement: Alta de vehículo
Operaciones SHALL crear un vehículo con patente y tipo, y la pantalla SHALL indicar qué dato corregir conservando lo escrito. La patente SHALL tener solo letras y números, con espacios, puntos o guiones opcionales entre ellos, y de 5 a 8 caracteres sin contar los separadores.

#### Scenario: Alta correcta
- **WHEN** Operaciones envía una patente y un tipo válidos
- **THEN** el vehículo aparece en la lista, activo, con la patente en mayúsculas y sin espacios en los extremos

#### Scenario: Patente con separadores
- **WHEN** la patente es `ab-1234`, `AB 1234` o `abcd12`
- **THEN** se crea y se guarda como `AB-1234`, `AB 1234` o `ABCD12`

#### Scenario: Patente vacía
- **WHEN** la patente está en blanco o no tiene ninguna letra ni dígito
- **THEN** no se crea nada y se pide una patente válida

#### Scenario: Patente con caracteres no permitidos
- **WHEN** la patente tiene símbolos distintos de espacio, punto o guion, como `AB#1234`
- **THEN** no se crea nada y el mensaje explica el formato esperado

#### Scenario: Patente demasiado corta o larga
- **WHEN** la patente tiene menos de 5 o más de 8 caracteres sin contar los separadores
- **THEN** no se crea nada y el mensaje explica el formato esperado

#### Scenario: Límites del largo
- **WHEN** la patente tiene exactamente 5 u 8 caracteres sin contar los separadores
- **THEN** se acepta

#### Scenario: Patente repetida
- **WHEN** la patente solo difiere de la de otro vehículo en mayúsculas, espacios o guiones
- **THEN** no se crea nada y se informa que ese vehículo ya existe

#### Scenario: Tipo inválido
- **WHEN** el tipo no es camión, tracto ni semirremolque
- **THEN** no se crea nada y se pide elegir un tipo

#### Scenario: Ayuda en el formulario
- **WHEN** Operaciones abre el formulario de patente
- **THEN** el campo declara el formato esperado y el navegador lo explica si el valor no lo cumple, sin sustituir al servidor
