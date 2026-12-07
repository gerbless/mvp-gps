## ADDED Requirements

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

## MODIFIED Requirements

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
