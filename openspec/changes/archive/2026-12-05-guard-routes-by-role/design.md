## Context

La aplicación tiene sesión en cookies, `readUser` y `readProfile`, y una sola pantalla por rol (`/ops/users/new`). No existe `proxy.ts`, y los Server Components no pueden guardar cookies renovadas. La seguridad de los datos la dan RLS y las Edge Functions.

## Goals / Non-Goals

**Goals:** que nadie vea vistas fuera de su rol, que cada rol tenga su navegación y que sin sesión se llegue a `/login`.

**Non-Goals:** renovar la sesión, perfil de usuario y pantallas de negocio.

## Decisions

1. **Guarda en cada página, no en `proxy.ts`.** Un proxy que consulte la sesión puede renovar tokens y tiene que reescribir las cookies; eso es el manejo de sesión de MVP-23. Además la guía de Next.js lo presenta como comprobación optimista que no reemplaza la del servidor. MVP-23 podrá añadirlo sin cambiar las guardas.
2. **El layout no es la guarda.** Los layouts no se vuelven a ejecutar al navegar, así que cada página llama a la guarda. El layout la reutiliza para pintar la navegación y la lectura se comparte dentro de la petición con `cache` de React.
3. **Una prueba exige la guarda.** Recorre las páginas de las tres áreas y falla si alguna no la usa, para que una pantalla nueva no quede abierta.
4. **Resultados de la guarda:** sin sesión → `/login`; otro rol, sin perfil o desactivada → `/`; servicio caído → aviso de recarga, sin redirigir.
5. **`/` reparte.** Con perfil activo redirige al área del rol conservando `error` y `notice`; en los demás casos muestra lo mismo que hoy. Así no cambian los destinos de inicio de sesión, cambio y cierre de sesión.
6. **Sin enlaces vacíos.** La navegación solo incluye pantallas que existen: inicio, cambiar contraseña, cerrar sesión y, para Operaciones, el alta.

## Risks / Trade-offs

- Sin `proxy.ts`, una sesión vencida sigue sin renovarse en el servidor hasta MVP-23. Es el comportamiento actual.
- La guarda es de interfaz: si una página la omitiera, RLS sigue protegiendo los datos. La prueba de la decisión 3 reduce ese descuido.
- Las navegaciones de Cliente y Conductor quedan casi iguales hasta que existan sus pantallas.
