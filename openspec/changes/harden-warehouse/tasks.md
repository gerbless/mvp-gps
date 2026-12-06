## 1. Ingresos

- [x] 1.1 Escribir `supabase/tests/warehouse_entries_test.sql` con un caso por escenario de `warehouse-entries` y verla fallar
- [x] 1.2 Crear la migración con las restricciones, el trigger del ingreso y la comprobación previa de datos

## 2. Despachos

- [x] 2.1 Escribir `supabase/tests/warehouse_dispatches_test.sql` y la prueba de concurrencia de despacho contra resolución, y verlas fallar
- [x] 2.2 Agregar a la migración el despacho único, el viaje de salida distinto y el estado final por despacho

## 3. Historial

- [x] 3.1 Escribir `supabase/tests/warehouse_history_test.sql` con un caso por escenario de `warehouse-history` y verla fallar
- [x] 3.2 Agregar a la migración los eventos que registra la base y el límite de tipos
- [x] 3.3 Reconstruir la base local y dejar en verde las pruebas nuevas y las existentes, incluida la migración sobre datos anteriores

## 4. Documentación y cierre

- [x] 4.1 Actualizar `DATA_MODEL.md`, `WAREHOUSE.md` y `ENVIRONMENT.md`
- [x] 4.2 Ejecutar las verificaciones del proyecto, la verificación independiente y la revisión nativa

## 5. Remoto (requiere autorización)

- [ ] 5.1 Contar y revisar las filas existentes, comprobar con `db push --dry-run` y aplicar
