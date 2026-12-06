## Context

`clients` y `sites` ya tienen RLS (Operaciones todo, cliente solo lee lo suyo), nombres con texto, coordenadas coherentes y nombre de organización único sin importar mayúsculas. Las pantallas de Operaciones siguen el patrón de `/ops/users`: `requireRole("operaciones")`, `Card`, acciones de servidor con estado y mensajes en español, y códigos de error de la base traducidos a texto.

## Goals / Non-Goals

**Goals:** pantallas de clientes y sitios, RUT chileno obligatorio y válido en todos los caminos que crean un cliente, y un sitio que no cambia de cliente.

**Non-Goals:** baja o desactivación, unicidad de RUT y sitios repetidos (MVP-33), conductores y vehículos (MVP-31 y MVP-32), vista del cliente.

## Decisions

- **Escritura directa con RLS.** Las acciones de servidor insertan y actualizan con la sesión de Operaciones. No hay efectos fuera de la fila, y las reglas ya viven en la base, así que una Edge Function no agrega nada. La base responde `23505` (nombre repetido), `23514` (dato inválido), `23502` (falta un dato), `LT317` y `42501` (permiso), y la acción los traduce.
- **RUT en la base.** `is_valid_rut(text)` (inmutable) acepta puntos opcionales, espacios solo en los extremos, guion obligatorio y `K` o `k`, con cuerpo de 7 u 8 dígitos y dígito verificador por módulo 11. `canonical_rut(text)` devuelve `NNNNNNNN-D` o nulo si no es válido. Un trigger `before insert or update of rut` guarda la forma canónica; la restricción `clients_rut_valid` exige `rut` no nulo, válido y canónico. Así una escritura que no pasa por la aplicación guarda el mismo formato.
- **Misma regla en tres lugares, un solo conjunto de casos.** SQL (autoridad), `lib/rut.ts` (mensaje inmediato en el formulario) y la Edge Function (rechazar antes de crear la cuenta, para no dejar altas a medias). Las tres se prueban con la misma lista de casos válidos e inválidos.
- **Presentación.** Se muestra `76.000.000-0`; se guarda `76000000-0`.
- **Inmutabilidad del sitio.** Trigger `before update of client_id on sites` con `LT317`, por el mismo patrón de otras tablas inmutables.
- **Migración sobre datos existentes.** Precheck `LT318`: si algún cliente tiene RUT nulo o inválido, la migración se detiene y dice que hay que decidir a mano. Si todos son válidos, se reescriben a su forma canónica antes de agregar la restricción. No se inventa ni se completa un RUT.
- **Alta por invitación.** `onboard_user_records` exige un RUT válido cuando crea la organización (`22023`). El formulario deja de decir «opcional» y la acción mapea el campo `clientRut`.
- **Pruebas SQL existentes.** Los 29 inserts de clientes llevan un RUT válido distinto cada uno, para no tener que volver a tocarlos cuando MVP-33 agregue unicidad.

## Risks / Trade-offs

- **Orden de despliegue en producción.** Si la migración llega antes que la función, el alta de una organización nueva falla (la función vieja puede mandar RUT vacío). Orden: desplegar `onboard-user`, luego aplicar la migración y desplegar la aplicación. Cada paso remoto necesita autorización aparte.
- **Datos de producción.** Si hay clientes sin RUT válido, la migración se detiene; es lo deseado, pero obliga a que Operaciones los complete antes. Se lee el conteo en solo lectura antes de aplicar.
- **Tres implementaciones de una regla.** Se acepta a cambio de dar un mensaje inmediato y de no dejar altas a medias; la prueba común evita que diverjan.
- **Sin unicidad de RUT.** Se pueden crear dos organizaciones con el mismo RUT hasta MVP-33.

## Migration Plan

Una migración nueva (`20261206070000_client_rut.sql`), aplicada primero en local y luego en `logitrack-mvp` con autorización, precedida por el despliegue de la Edge Function y la lectura del conteo de clientes sin RUT válido.
