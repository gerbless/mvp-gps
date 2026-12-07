# phone-input Specification

## Purpose
TBD - created by archiving change validate-master-data. Update Purpose after archive.
## Requirements
### Requirement: Escrituras chilenas comunes
Un teléfono escrito de una forma chilena común SHALL convertirse a formato internacional antes de enviarse, en el alta de usuarios, el perfil propio y la edición de usuarios.

#### Scenario: Móvil con espacios
- **WHEN** se escribe `9 1234 5678`
- **THEN** se envía `+56912345678`

#### Scenario: Con código de país sin signo
- **WHEN** se escribe `56912345678` o `56 9 1234 5678`
- **THEN** se envía `+56912345678`

#### Scenario: Con prefijo 00
- **WHEN** se escribe `0056912345678`
- **THEN** se envía `+56912345678`

#### Scenario: Con signo, guiones y paréntesis
- **WHEN** se escribe `+56 (9) 1234-5678`
- **THEN** se envía `+56912345678`

#### Scenario: Ya en formato internacional
- **WHEN** se escribe `+56912345678`
- **THEN** se envía igual

#### Scenario: Número de otro país con signo
- **WHEN** se escribe `+54 11 2345 6789`
- **THEN** se envía `+541123456789` sin tocar el código de país

#### Scenario: Valor que no se reconoce
- **WHEN** se escribe `llamar luego` o un número demasiado corto
- **THEN** se envía tal como se escribió y la regla de siempre lo rechaza con su mensaje, conservando lo escrito en el formulario

#### Scenario: Teléfono vacío
- **WHEN** el campo está vacío
- **THEN** se envía vacío y rige la regla de cada pantalla: obligatorio para un conductor, opcional para los demás

### Requirement: Ayuda de formato en el formulario
Los campos de teléfono SHALL declarar en el navegador el formato aceptado y un mensaje que lo explique, sin sustituir la validación del servidor.

#### Scenario: Formato visible
- **WHEN** Operaciones o una persona con perfil abre un formulario con teléfono
- **THEN** el campo indica un ejemplo y el navegador explica el formato si el valor no se parece a un teléfono

#### Scenario: El servidor decide
- **WHEN** el navegador no valida o se evita el formulario
- **THEN** el servidor y la base aplican las mismas reglas

