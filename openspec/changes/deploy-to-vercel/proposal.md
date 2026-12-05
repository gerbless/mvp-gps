## Why

La aplicación solo se ejecuta en equipos locales. MVP-15 (épica E1) la publica en Vercel para que cada cambio en `main` quede desplegado y accesible en una URL estable.

## What Changes

- Crear el proyecto `logitrack-mvp` en Vercel, vinculado al repositorio `gerbless/mvp-gps`, con `main` como rama de producción.
- Configurar las variables de entorno que la aplicación necesita.
- Agregar `vercel.json` con la región de funciones cercana a la base de datos.
- Fijar la versión mayor de Node.js en `package.json`.
- Publicar la aplicación en `logitrack-mvp.vercel.app` y documentar el flujo de despliegue.

## Capabilities

### New Capabilities
- `continuous-deployment`: despliegue automático de `main`, configuración del entorno y URL pública de la aplicación.

### Modified Capabilities

Ninguna.

## Impact

- Archivos: `vercel.json`, `package.json`, `tests/project-config.test.ts`, `ENVIRONMENT.md`, `README.md`.
- Servicios externos: se crea un proyecto en Vercel y se instala o autoriza la aplicación de GitHub de Vercel sobre el repositorio.
- La aplicación pasa a ser accesible públicamente. Hoy muestra una página inicial sin datos ni inicio de sesión.
