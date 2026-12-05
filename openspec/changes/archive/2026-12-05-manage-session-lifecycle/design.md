## Context

`lib/supabase/server.ts` ignora la escritura de cookies desde un Server Component a la espera de un proxy. Next.js 16 llama `proxy.ts` al antiguo middleware y Supabase indica renovar ahí la sesión.

## Goals / Non-Goals

**Goals:** que la sesión se mantenga mientras sea válida, que su fin se entienda y que cerrar sesión la limpie.

**Non-Goals:** autorización en el proxy, políticas de duración de sesión y renovación en segundo plano en el navegador.

## Decisions

1. **El proxy solo renueva.** No lee perfiles ni decide accesos: las guardas de cada página y RLS siguen siendo la autoridad. La renovación entrega las cookies nuevas tanto a la página que se va a pintar como al navegador, junto con las cabeceras que impiden almacenar la respuesta.
2. **Sin cliente de Supabase en el navegador.** La sesión vive en cookies manejadas por el servidor; un segundo renovador competiría por el mismo token. La sesión se renueva en la siguiente navegación o acción.
3. **Fin de sesión con aviso.** Solo cuando había una sesión y Auth la rechaza de forma definitiva se redirige una página protegida a `/login?error=expired`. Quien nunca inició sesión no ve el aviso.
4. **Falla distinta de rechazo.** La sesión solo se elimina cuando Auth la rechaza con un código propio. Ante errores de red, tiempo agotado, solicitudes concurrentes, límite, servidor o una respuesta sin código (por ejemplo del gateway) se conservan las cookies, tanto en el proxy como en las acciones enviadas. «Cerrar sesión» es la excepción: quita la sesión del dispositivo de todas formas.
5. **Cierre local.** `signOut` usa el alcance `local`: cerrar en el computador no corta la sesión del teléfono del conductor. El cambio de contraseña sigue revocando las demás sesiones. Con ese alcance la librería quita la sesión del dispositivo aunque el servicio no responda; en ese caso se llega a `/login` avisando que no se pudo confirmar, en lugar de decir que la sesión no se cerró.
6. **`/auth/confirm` queda fuera del proxy.** El enlace de invitación crea su propia sesión y renovar una anterior en la misma respuesta podría sobrescribirla.

## Risks / Trade-offs

- Quien pierda un dispositivo no puede cerrarlo desde «Cerrar sesión»; debe cambiar la contraseña o pedir la desactivación (MVP-70).
- El proxy agrega una comprobación de sesión por página con sesión; se excluyen los archivos estáticos y quien no tiene sesión.
- La librería reintenta unos 30 s ante una caída y la página ya lo hace: el proxy hace un solo intento de 5 s como máximo. La espera de la página durante una caída no cambia.
- Es un cambio de autenticación: requiere verificación independiente y recorrido con sesiones vencidas de verdad contra la base local.
