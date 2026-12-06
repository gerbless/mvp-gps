## Why

MVP-30 pide que Operaciones cree, edite y liste clientes y sus sitios para reutilizarlos al crear solicitudes. Hoy no existe ninguna pantalla de esto: un cliente solo nace dentro del alta de un usuario, y los sitios no se pueden crear desde la aplicación.

La auditoría encontró tres huecos que conviene cerrar junto con las pantallas:

- **RUT:** `clients.rut` es texto libre y opcional. El RUT identifica a la organización, así que pasa a ser obligatorio y con formato de RUT chileno (dígito verificador incluido).
- **Sitios:** `sites.client_id` se puede cambiar. Mover un sitio a otro cliente dejaría solicitudes y viajes apuntando a un sitio que ya no es de su cliente.
- **Alta por invitación:** crea la organización con un RUT opcional y sin validarlo; debe usar la misma regla.

## What Changes

- Pantallas solo para Operaciones: lista y alta de clientes (`/ops/clients`), edición de un cliente con sus sitios y alta de sitio (`/ops/clients/[id]`), edición de un sitio. Dos enlaces nuevos en la navegación.
- Acciones de servidor con la sesión de Operaciones directo sobre las tablas; las reglas las imponen RLS y las restricciones, y las acciones traducen los errores a mensajes claros.
- RUT chileno: función de validación en la base (módulo 11), `clients.rut` obligatorio, guardado en forma canónica (`76000000-0`) y mostrado con puntos. Misma regla en la aplicación y en la Edge Function de alta de usuarios.
- Migración: `sites.client_id` inmutable; precheck que detiene la migración si hay clientes sin RUT válido.
- El alta de un usuario cliente con organización nueva exige un RUT válido (formulario, Edge Function y función SQL).
- Los 29 inserts de clientes de las pruebas SQL pasan a llevar un RUT válido.

## Capabilities

### New Capabilities

- `client-management`: acceso, listado, alta y edición de clientes y de sus sitios por Operaciones.
- `chilean-rut`: formato, validación, normalización y obligatoriedad del RUT de un cliente.

### Modified Capabilities

- `user-onboarding`: crear una organización nueva exige un RUT válido.
- `master-data`: un sitio no cambia de cliente.

## Impact

- Base de datos: migración nueva (`rut`, `sites.client_id`), funciones `is_valid_rut` y `canonical_rut`, `onboard_user_records`. Códigos de error nuevos `LT317` y `LT318`.
- Aplicación: `app/ops/clients/**`, `lib/clients/**`, `lib/rut.ts`, `lib/auth/areas.ts`, formulario y acción de alta de usuarios.
- Edge Function `onboard-user`: validación del RUT. Se despliega aparte del cambio de base de datos, y el orden importa (ver `design.md`).
- Pruebas SQL: 26 archivos con inserts de clientes, más pruebas nuevas.
- Producción: hay que contar clientes sin RUT válido antes de migrar.

## Supuestos

- El RUT acepta puntos opcionales, guion y `K` en mayúscula o minúscula; el cuerpo tiene 7 u 8 dígitos. Se guarda sin puntos y con guion.
- No se agrega unicidad de RUT: los duplicados evidentes son de MVP-33.
- Coordenadas opcionales, ambas o ninguna, validadas por la base. Listas ordenadas por nombre.
- Sin baja ni desactivación de clientes o sitios: el ticket no la pide y las claves foráneas impiden borrar lo que está en uso.
- El RUT del dueño de una carga en bodega (`warehouse_entries.owner_rut`) no cambia.
