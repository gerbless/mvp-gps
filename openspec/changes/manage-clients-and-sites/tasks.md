## 1. Base de datos: RUT y sitios

- [x] 1.1 Escribir `supabase/tests/client_rut_test.sql` con los casos de `chilean-rut` y de `master-data` y verlos fallar
- [x] 1.2 Crear la migración `20261206070000_client_rut.sql`: `is_valid_rut`, `canonical_rut`, precheck `LT318`, normalización, restricción, trigger de `sites.client_id` (`LT317`) y `onboard_user_records` con RUT obligatorio
- [x] 1.3 Dar un RUT válido distinto a los 29 inserts de clientes de las pruebas SQL
- [x] 1.4 Prueba de actualización (`client_rut_upgrade_test.sh`): precheck, normalización de datos válidos y sitios existentes

## 2. Aplicación: RUT y alta de usuarios

- [x] 2.1 `lib/rut.ts` con validación, normalización y formato, con tests que usan la lista común de casos
- [x] 2.2 Edge Function `onboard-user`: validar el RUT antes de crear la cuenta, con la misma lista de casos
- [x] 2.3 Formulario y acción del alta de usuarios: RUT obligatorio y mensaje del campo `clientRut`

## 3. Aplicación: pantallas de clientes y sitios

- [x] 3.1 `lib/clients/**`: lectura y acciones de servidor con traducción de errores, con tests
- [x] 3.2 Páginas `/ops/clients`, `/ops/clients/[id]` y edición de sitio, y el enlace «Clientes» en la navegación
- [x] 3.3 Tests de las pantallas (acceso por rol, lista vacía, servicio no disponible, errores)

## 4. Verificación y documentación

- [x] 4.1 Mutaciones de la migración y de `lib/rut.ts`, con 0 sobrevivientes
- [x] 4.2 Actualizar `DATA_MODEL.md`, `ENVIRONMENT.md` y `AUTH_AND_ROLES.md`
- [x] 4.3 Reconstruir la base local y dejar en verde las pruebas SQL, de concurrencia y de actualización, y `prettier`, `eslint`, `tsc` y `vitest`
- [x] 4.4 Verificación independiente y revisión nativa

## 5. Remoto (requiere autorización por operación)

- [ ] 5.1 Leer en solo lectura cuántos clientes no tienen RUT válido
- [ ] 5.2 Desplegar la Edge Function `onboard-user`
- [ ] 5.3 Comprobar con `db push --dry-run`, aplicar la migración y verificar
