# continuous-deployment Specification

## Purpose
Definir cómo se despliega la aplicación en Vercel, qué entorno necesita y en qué URL queda disponible.
## Requirements
### Requirement: Despliegue automático de la rama principal
Cada cambio que llegue a `main` SHALL generar un despliegue de producción en Vercel sin pasos manuales.

#### Scenario: Integración en main
- **WHEN** se integra un cambio en `main`
- **THEN** Vercel crea un despliegue de producción de ese commit y termina en estado listo

### Requirement: Aplicación accesible en el subdominio del MVP
La aplicación SHALL estar disponible por HTTPS en el subdominio asignado al MVP, preferentemente `logitrack-mvp.vercel.app`.

#### Scenario: Acceso público
- **WHEN** una persona sin cuenta de Vercel abre la URL de producción
- **THEN** recibe la página inicial de LogiTrack con respuesta HTTP 200

### Requirement: Entorno configurado sin exponer secretos
El proyecto de Vercel SHALL tener las variables que la aplicación usa, y el repositorio MUST NOT contener sus valores secretos.

#### Scenario: Variables de la aplicación
- **WHEN** se revisan las variables del proyecto en Vercel
- **THEN** existen `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `ENABLE_EXPERIMENTAL_COREPACK`

#### Scenario: Sin privilegios innecesarios
- **WHEN** ningún código desplegado usa la clave `service_role`
- **THEN** esa clave no está configurada en Vercel

### Requirement: Compilación reproducible
El despliegue SHALL compilar con la versión de pnpm declarada en el repositorio, una versión mayor fija de Node.js y la región de funciones declarada.

#### Scenario: Configuración versionada
- **WHEN** se ejecutan las pruebas de configuración
- **THEN** confirman Node.js 24 y la región `gru1`

