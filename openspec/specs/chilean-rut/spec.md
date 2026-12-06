# chilean-rut Specification

## Purpose
TBD - created by archiving change manage-clients-and-sites. Update Purpose after archive.
## Requirements
### Requirement: Formato de RUT chileno
Un RUT SHALL tener un cuerpo de 7 u 8 dígitos y un dígito verificador (un dígito o `K`) que coincida con el cálculo por módulo 11. El guion es obligatorio. Se aceptan puntos en cualquier posición, espacios solo al principio y al final, y `K` en mayúscula o minúscula.

#### Scenario: RUT válido con puntos y guion
- **WHEN** se valida `76.000.000-0`
- **THEN** es válido

#### Scenario: RUT válido sin puntos
- **WHEN** se valida `76000000-0`
- **THEN** es válido

#### Scenario: Dígito verificador K
- **WHEN** se valida un RUT cuyo verificador calculado es 10, escrito con `K` o con `k`
- **THEN** es válido en ambos casos

#### Scenario: Verificador incorrecto
- **WHEN** se valida `76.000.000-1`
- **THEN** es inválido

#### Scenario: Cuerpo fuera de rango
- **WHEN** el cuerpo tiene menos de 7 o más de 8 dígitos
- **THEN** es inválido

#### Scenario: Sin guion
- **WHEN** se valida `760000000`
- **THEN** es inválido

#### Scenario: Caracteres no permitidos
- **WHEN** el valor contiene letras distintas de `K`, otros signos, o está vacío o en blanco
- **THEN** es inválido

### Requirement: El RUT de un cliente es obligatorio y válido
Todo cliente SHALL tener un RUT válido, sin importar por qué camino se cree o se modifique.

#### Scenario: Cliente sin RUT
- **WHEN** se inserta un cliente sin RUT, o se deja en blanco o se pone nulo en una edición
- **THEN** la base lo rechaza

#### Scenario: Cliente con RUT inválido
- **WHEN** se inserta o se edita un cliente con un RUT que no es válido
- **THEN** la base lo rechaza

#### Scenario: Cliente con RUT válido
- **WHEN** se inserta un cliente con un RUT válido
- **THEN** se acepta

### Requirement: El RUT se guarda en una sola forma
La base SHALL guardar el RUT sin puntos ni espacios, con guion y con `K` en mayúscula, y la aplicación SHALL mostrarlo con puntos.

#### Scenario: Escrito con puntos y K minúscula
- **WHEN** se guarda un cliente con el RUT `1.000.005-k` válido
- **THEN** la base lo guarda como `1000005-K`

#### Scenario: Mostrado en pantalla
- **WHEN** la lista o el detalle muestran un cliente con RUT `76000000-0`
- **THEN** se ve `76.000.000-0`

### Requirement: La migración protege los datos existentes
La migración SHALL detenerse si existe un cliente sin RUT válido, y SHALL dejar en forma canónica los RUT válidos existentes.

#### Scenario: Cliente sin RUT válido al migrar
- **WHEN** se aplica la migración sobre una base con un cliente sin RUT o con un RUT inválido
- **THEN** se detiene con un mensaje que pide completarlo a mano, y no cambia nada

#### Scenario: RUT válidos al migrar
- **WHEN** se aplica la migración sobre una base cuyos clientes tienen RUT válidos escritos con puntos
- **THEN** quedan guardados en su forma canónica

