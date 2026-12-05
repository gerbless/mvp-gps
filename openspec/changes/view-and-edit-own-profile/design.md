## Context

RLS deja a cada persona leer su perfil, pero solo Operaciones puede escribir en `profiles`. El Cliente puede leer su organización, y el Conductor su registro y su vehículo asignado. El teléfono del Conductor es obligatorio en el alta, en formato internacional.

## Goals / Non-Goals

**Goals:** que cada rol vea sus datos y pueda corregir nombre y teléfono sin ampliar lo que puede escribir.

**Non-Goals:** cambio de email, administración de usuarios y asignación de vehículos.

## Decisions

1. **Función `update_own_profile`, no una política de actualización.** Una política por fila dejaría a la persona escribir cualquier columna, incluido su rol; limitar columnas con permisos afectaría también a Operaciones. La función `security definer` actualiza solo `full_name` y `phone` de `auth.uid()` con perfil activo, ejecutable por `authenticated`.
2. **La base de datos valida.** Nombre obligatorio; teléfono en formato internacional sin espacios, obligatorio para Conductor y opcional para el resto. La función responde con un código por cada rechazo y la acción solo lo traduce.
3. **Sin Edge Function.** No hay efectos fuera de una fila ni secretos: una acción de servidor llama a la función con la sesión de la persona.
4. **Una página por área** (`/ops/profile`, `/cliente/profile`, `/conductor/profile`) con componentes compartidos, para conservar la navegación y la guarda de cada área.
5. **Vehículo de solo lectura**, leído con la sesión del conductor. Sin asignación se indica «Sin vehículo asignado».

6. **Verificación preparada, no implementada.** `profiles.phone_verified_at` y un disparador: cualquier cambio de teléfono la borra, también el hecho por Operaciones, y los roles de la API no pueden ponerla. El envío y la comprobación de códigos son MVP-71; no se crean tablas de códigos por adelantado.

## Risks / Trade-offs

- Hasta MVP-32 nadie asigna vehículos desde la aplicación: en la demo habrá que asignarlos por SQL.
- La migración debe aplicarse al remoto antes de integrar; sin ella la vista pide recargar y no se puede guardar.
- Hasta MVP-71 todos los teléfonos aparecen «Sin verificar».
- La regla del teléfono queda en la base y en la función de alta. Una prueba comprueba que ambas aceptan y rechazan los mismos ejemplos.
