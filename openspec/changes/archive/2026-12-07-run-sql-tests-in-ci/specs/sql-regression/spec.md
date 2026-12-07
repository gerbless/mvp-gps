## ADDED Requirements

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
