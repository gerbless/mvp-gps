# continuous-integration Specification

## Purpose
Definir las verificaciones automáticas de cada cambio y mantener correcta la estructura documentada del repositorio.
## Requirements
### Requirement: Verificación de cada cambio
El repositorio SHALL ejecutar automáticamente lint, comprobación de formato, comprobación de tipos, pruebas y build en cada pull request y en cada push a `main`. Si una verificación falla, el resultado MUST quedar marcado como fallido en GitHub.

#### Scenario: Pull request correcto
- **WHEN** se abre o actualiza un pull request cuyo código pasa las cinco verificaciones
- **THEN** GitHub muestra la verificación en estado exitoso

#### Scenario: Pull request con un error
- **WHEN** una de las cinco verificaciones falla
- **THEN** GitHub muestra la verificación en estado fallido e indica el paso que falló

### Requirement: Verificación sin secretos
El workflow MUST ejecutarse sin secretos del proyecto, con permisos de solo lectura sobre el repositorio, y MUST NOT conectarse al proyecto remoto de Supabase. Esto vale para todos sus jobs, incluido el de la base de datos, que trabaja solo con contenedores del runner.

#### Scenario: Compilación en CI
- **WHEN** el workflow compila la aplicación
- **THEN** usa valores de relleno para las variables públicas de Supabase

#### Scenario: Base de datos en CI
- **WHEN** el job `database` levanta Supabase y ejecuta las pruebas
- **THEN** no usa secretos ni variables del proyecto y ningún paso usa `--remote` ni `--linked`

#### Scenario: Acciones fijadas
- **WHEN** un job usa una acción de terceros
- **THEN** está fijada a un commit

### Requirement: Estructura documentada correcta
La documentación de entrada SHALL describir la estructura de carpetas existente, y toda ruta a un documento del repositorio que figure en `README.md` o `AGENTS.md` MUST existir.

#### Scenario: Ruta rota
- **WHEN** `README.md` o `AGENTS.md` mencionan un documento que no existe
- **THEN** las pruebas fallan

### Requirement: Regresión de la base de datos en CI
El workflow SHALL ejecutar, en cada pull request y en cada push a `main`, un job `database` que levante la base local de Supabase en el runner y ejecute `bash supabase/tests/run-all.sh`. Si una prueba falla, el job MUST quedar marcado como fallido en GitHub.

#### Scenario: Pull request correcto
- **WHEN** se abre o actualiza un pull request cuyas pruebas de base de datos pasan
- **THEN** GitHub muestra el job `database` en estado exitoso

#### Scenario: Una prueba SQL o de concurrencia falla
- **WHEN** una prueba `*_test.sql` o `*_concurrency_test.sh` falla
- **THEN** GitHub muestra el job `database` en estado fallido y el registro indica qué prueba falló

#### Scenario: Base nueva en cada ejecución
- **WHEN** corre el job
- **THEN** las migraciones y el seed se aplican sobre una base nueva del runner antes de las pruebas

#### Scenario: Una prueba nueva sin editar listas
- **WHEN** se agrega un `*_test.sql`, un `*_concurrency_test.sh` o un `*_upgrade_test.sh` en `supabase/tests/`
- **THEN** el job la ejecuta sin cambiar el workflow ni ninguna lista

#### Scenario: Independiente de la aplicación
- **WHEN** falla el job `database`
- **THEN** el job `checks` de la aplicación mantiene su propio resultado

#### Scenario: Plazo
- **WHEN** el job se cuelga
- **THEN** GitHub lo corta a los 30 minutos

