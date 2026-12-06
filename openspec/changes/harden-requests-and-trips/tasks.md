## 1. Reglas de solicitudes

- [x] 1.1 Escribir `supabase/tests/requests_test.sql` con un caso por escenario de `request-rules` y verla fallar
- [x] 1.2 Crear la migración con las reglas de motivo y contactos y la comprobación previa de datos

## 2. Asignaciones y eventos del viaje

- [x] 2.1 Escribir `supabase/tests/trip_history_test.sql` con un caso por escenario de `trip-assignments` y `trip-events`, y verla fallar
- [x] 2.2 Agregar a la migración la tabla de asignaciones, su mantenimiento y su protección
- [x] 2.3 Agregar el registro automático de eventos, la regla de coherencia y el evento inicial de los viajes existentes
- [x] 2.4 Reconstruir la base local y dejar en verde las pruebas nuevas y las existentes, incluida la migración sobre datos anteriores

## 3. Documentación y cierre

- [x] 3.1 Actualizar `DATA_MODEL.md` y `TRIP_LIFECYCLE.md`
- [x] 3.2 Ejecutar las verificaciones del proyecto, la verificación independiente y la revisión nativa

## 4. Remoto (requiere autorización)

- [ ] 4.1 Comprobar que las solicitudes y contactos existentes cumplen las reglas, revisar con `db push --dry-run` y aplicar
