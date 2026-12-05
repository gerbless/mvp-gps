# supabase-client Specification

## Purpose
Definir cómo la aplicación se conecta a Supabase desde el navegador y el servidor, con configuración por entorno y sin exponer secretos.

## Requirements
### Requirement: Configuración por variables de entorno
Los clientes de Supabase SHALL obtener la URL y la key pública desde `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

#### Scenario: Variables definidas
- **WHEN** ambas variables tienen valor
- **THEN** la configuración entrega esos valores a los clientes

#### Scenario: Variable ausente
- **WHEN** falta alguna de las dos variables o está vacía
- **THEN** se produce un error que nombra la variable faltante

### Requirement: Clientes para navegador y servidor
El proyecto SHALL ofrecer un cliente de Supabase para componentes de navegador y otro para código de servidor que lea y escriba la sesión mediante cookies.

#### Scenario: Uso en servidor
- **WHEN** código de servidor crea el cliente
- **THEN** el cliente lee las cookies de la solicitud actual

#### Scenario: Escritura de cookies no permitida
- **WHEN** se intentan escribir cookies desde un Server Component
- **THEN** el cliente ignora únicamente esa restricción y propaga cualquier otro error de escritura

### Requirement: Sin secretos expuestos
El repositorio MUST NOT contener keys reales, y la aplicación MUST NOT usar la service role key.

#### Scenario: Archivo de ejemplo
- **WHEN** se revisa `.env.example`
- **THEN** lista todas las variables documentadas en `logitrack_docs/docs/ENVIRONMENT.md`, sin valores reales

