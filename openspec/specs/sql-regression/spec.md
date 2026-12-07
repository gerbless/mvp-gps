# sql-regression Specification

## Purpose
TBD - created by archiving change speed-up-sql-regression. Update Purpose after archive.
## Requirements
### Requirement: Las pruebas de actualización usan una base clonada
Cada `*_upgrade_test.sh` SHALL obtener su base anterior a la migración clonando una plantilla de esa versión, y SHALL NOT reiniciar la base `postgres` local.

#### Scenario: Base anterior sin reinicio
- **WHEN** se ejecuta un `*_upgrade_test.sh`
- **THEN** trabaja sobre su propia base clonada y `postgres` no se reinicia ni cambia

#### Scenario: Limpieza
- **WHEN** el script termina, con éxito o con fallo
- **THEN** su base clonada ya no existe

### Requirement: La plantilla se construye una vez y se reconstruye sola
Una plantilla SHALL construirse una sola vez por versión previa y conjunto de migraciones, y SHALL reconstruirse si cambian las migraciones hasta esa versión.

#### Scenario: Reutilización
- **WHEN** dos scripts piden la misma versión previa
- **THEN** la plantilla se construye una vez y ambos la clonan

#### Scenario: Migraciones cambiadas
- **WHEN** cambia un archivo de `supabase/migrations/` anterior a esa versión
- **THEN** la plantilla anterior no se reutiliza

### Requirement: Las pruebas de actualización pueden correr en paralelo
Los `*_upgrade_test.sh` SHALL poder ejecutarse a la vez sin pisarse.

#### Scenario: Ejecución simultánea
- **WHEN** se ejecutan los cinco scripts a la vez
- **THEN** cada uno termina con su resultado esperado

### Requirement: Ejecutor único de la regresión
`supabase/tests/run-all.sh` SHALL ejecutar las pruebas SQL, las de concurrencia y las de actualización, mostrar el tiempo de cada fase y terminar distinto de cero si alguna falla.

#### Scenario: Todo en verde
- **WHEN** se ejecuta `run-all.sh` sobre una base local reconstruida
- **THEN** muestra cada prueba con su resultado, el tiempo de cada fase y sale con 0

#### Scenario: Una prueba falla
- **WHEN** una prueba falla
- **THEN** el ejecutor lo informa con el nombre de la prueba, termina las demás y sale distinto de cero

### Requirement: Solo la base local
El ayudante de clonado SHALL actuar únicamente sobre el contenedor de base de datos local.

#### Scenario: Sin contenedor local
- **WHEN** el contenedor local no existe o no responde
- **THEN** el ayudante falla con un mensaje claro y no intenta otra conexión

### Requirement: Log de las pruebas que fallan en CI
Cuando la variable `CI` esté definida, `supabase/tests/run-all.sh` SHALL imprimir, además del resumen, el log completo de cada prueba que falló, identificado por su nombre. Sin `CI` el ejecutor MUST NOT cambiar su salida.

#### Scenario: Falla en CI
- **WHEN** una prueba falla y `CI` está definida
- **THEN** la salida incluye el log completo de esa prueba bajo un encabezado con su nombre, antes del resumen de fallos

#### Scenario: Falla en local
- **WHEN** una prueba falla y `CI` no está definida
- **THEN** la salida es la de siempre: el nombre de la prueba y su primer error

#### Scenario: Todo en verde en CI
- **WHEN** todas las pruebas pasan y `CI` está definida
- **THEN** la salida no incluye ningún log de prueba

### Requirement: Un directorio de pruebas alternativo para probar el ejecutor
`supabase/tests/run-all.sh` SHALL ejecutar las pruebas del directorio que indique `RUN_ALL_TESTS_DIR`, y las de `supabase/tests` cuando no esté definida, para poder probar el ejecutor sin una base de datos.

#### Scenario: Nombre del fallo y log
- **WHEN** una prueba falla con `CI` definida
- **THEN** el nombre bajo el que el resumen la lista es el mismo bajo el que se imprime su log, tanto para una prueba SQL como para un script y para la que termina con un número de errores esperados

#### Scenario: Sin variable
- **WHEN** `RUN_ALL_TESTS_DIR` no está definida
- **THEN** el ejecutor usa `supabase/tests`

