## Why

Los formularios de maestros ya exigen campos obligatorios y largos máximos, y la base rechaza patentes y nombres repetidos. Pero MVP-33 pide además formato de patente y de teléfono con mensajes claros en cliente y servidor, y hoy: la patente solo exige una letra o un número (cualquier texto de hasta 20 caracteres pasa), y el teléfono solo se acepta tal como lo exige la base (`+56912345678`), de modo que quien escribe `9 1234 5678` o `56912345678` recibe un rechazo aunque el número sea válido. Ningún campo de patente o teléfono avisa del formato antes de enviar.

## What Changes

- **Patente con formato**: solo letras y números, con espacios, puntos o guiones opcionales entre ellos, y entre 5 y 8 caracteres sin contar los separadores. Se guarda en mayúsculas, recortada y con los separadores tal como se escribieron. Cubre patentes antiguas, nuevas y de semirremolques sin rechazar formas legítimas. Vale para el alta y la edición.
- **Teléfono tolerante**: una función compartida convierte a formato internacional las escrituras chilenas comunes (`9 1234 5678`, `56912345678`, `0056912345678`, `+56 9 1234 5678`, con espacios, guiones, puntos o paréntesis) antes de enviarlo, en el alta de usuarios, el perfil propio y la edición de usuarios. Un número que no se reconoce se envía tal como se escribió y lo rechaza la regla de siempre, con su mismo mensaje.
- **Ayuda en el cliente**: los campos de patente y de teléfono declaran un patrón y un mensaje de formato para que el navegador explique antes de enviar. El servidor sigue validando todo.
- Sin migraciones ni cambios de esquema: la regla internacional del teléfono y el índice único de patente quedan como están. Fuera de alcance: duplicados de sitios, desactivar un vehículo con viaje sin terminar (lo cubrirá la asignación de viajes, E6) y otros formatos de teléfono fijo.

## Capabilities

### New Capabilities
- `phone-input`: aceptar escrituras chilenas comunes de un teléfono y convertirlas a formato internacional antes de guardarlas, con ayuda de formato en el formulario.

### Modified Capabilities
- `vehicle-management`: el alta (y por tanto la edición) exige una patente con formato válido y la guarda en mayúsculas.

## Impact

- Código nuevo en `lib/phone.ts` y `lib/vehicles/plate.ts`; cambios en `lib/vehicles/actions.ts`, `lib/users/onboard.ts`, `lib/users/profile.ts`, `lib/users/admin.ts` y los formularios de vehículo, alta de usuario, perfil y edición de usuario.
- Pruebas de las dos funciones y de cada acción y formulario que las usa.
- Sin impacto en la base remota ni en contratos existentes: lo que llega a la base es siempre una patente o un teléfono que ya cumplía su regla.
