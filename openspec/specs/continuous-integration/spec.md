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
El workflow MUST ejecutarse sin secretos del proyecto, con permisos de solo lectura sobre el repositorio, y MUST NOT conectarse al proyecto remoto de Supabase.

#### Scenario: Compilación en CI
- **WHEN** el workflow compila la aplicación
- **THEN** usa valores de relleno para las variables públicas de Supabase

### Requirement: Estructura documentada correcta
La documentación de entrada SHALL describir la estructura de carpetas existente, y toda ruta a un documento del repositorio que figure en `README.md` o `AGENTS.md` MUST existir.

#### Scenario: Ruta rota
- **WHEN** `README.md` o `AGENTS.md` mencionan un documento que no existe
- **THEN** las pruebas fallan

