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
- [ ] 3.3 Agregar `.env.example` y un `.env.local` no versionado (pendiente: los permisos del agente impiden escribir archivos de entorno)

## 4. Cierre

- [x] 4.1 Verificar `pnpm lint`, `pnpm test`, `pnpm build` y que `/` responda 200
- [x] 4.2 Actualizar `README.md` y `ENVIRONMENT.md` con los pasos de ejecución
