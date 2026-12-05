## 1. Base de la aplicación

- [x] 1.1 Habilitar pnpm con Corepack (usado como `corepack pnpm`; `corepack enable` queda para cada equipo)
- [x] 1.2 Generar la app Next.js (TypeScript, Tailwind, ESLint, App Router) y copiarla a la raíz sin sobrescribir archivos existentes
- [x] 1.3 Configurar Prettier y verificar `pnpm lint` y `pnpm build`

## 2. Interfaz

- [x] 2.1 Inicializar shadcn/ui y agregar `button`, `card`, `input` y `label`
- [x] 2.2 Crear la página base en español usando `button` y `card`

## 3. Supabase

- [x] 3.1 Configurar Vitest y escribir las pruebas de la configuración de entorno, que deben fallar primero
- [x] 3.2 Implementar la configuración de entorno y los clientes en `lib/supabase/`
- [x] 3.3 Agregar `.env.example` (creado por el usuario, que confirmó que no tiene valores reales); `.env.local` queda en cada equipo

## 4. Cierre

- [x] 4.1 Verificar `pnpm lint`, `pnpm test`, `pnpm build` y que `/` responda 200
- [x] 4.2 Actualizar `README.md` y `ENVIRONMENT.md` con los pasos de ejecución

## 5. Observaciones de la revisión

- [x] 5.1 R3-001: propagar los errores de escritura de cookies que no sean la restricción de Server Components
- [x] 5.2 R3-002: fijar con una prueba la configuración que impide modificar `AGENTS.md` y agregar `pnpm typecheck`
- [x] 5.3 R3-003: exigir Node.js 22 o superior
