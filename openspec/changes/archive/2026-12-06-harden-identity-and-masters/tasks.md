## 1. Integridad de maestros

- [x] 1.1 Escribir `supabase/tests/masters_test.sql` con un caso por escenario de `master-data` y verla fallar
- [x] 1.2 Crear la migración con las reglas de conductor, nombres, patente, coordenadas y borrado de cliente

## 2. Vehículos, viajes e historial

- [x] 2.1 Escribir `supabase/tests/vehicle_usage_test.sql` y la prueba de concurrencia, y verlas fallar
- [x] 2.2 Crear la migración de asignaciones, copiando los datos actuales, y actualizar la política de vehículos
- [x] 2.3 Agregar las reglas de viaje activo y asignación automática, y el registro de uso con destino y su RLS
- [x] 2.4 Reconstruir la base local y dejar en verde las pruebas nuevas y las existentes

## 3. Documentación y cierre

- [x] 3.1 Actualizar `DATA_MODEL.md`, `TRIP_LIFECYCLE.md` y `ENVIRONMENT.md`
- [x] 3.2 Ejecutar las verificaciones del proyecto, la verificación independiente y la revisión nativa

## 4. Remoto (requiere autorización)

- [ ] 4.1 Comprobar que los datos existentes cumplen las reglas, revisar con `db push --dry-run` y aplicar
