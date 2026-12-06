## 1. Evidencia

- [x] 1.1 Escribir `supabase/tests/evidence_integrity_test.sql` con un caso por escenario de `evidence-integrity` y verla fallar
- [x] 1.2 Crear la migración con la fecha del servidor, las reglas de ruta y firmante y la comprobación previa de datos

## 2. Enlaces

- [x] 2.1 Escribir `supabase/tests/evidence_links_test.sql` con un caso por escenario de `evidence-links` y verla fallar
- [x] 2.2 Agregar a la migración las reglas de hash y vigencia y la protección que deja solo la revocación

## 3. Notificaciones

- [x] 3.1 Escribir `supabase/tests/notification_delivery_test.sql` y la prueba de concurrencia de dos envíos, y verlas fallar
- [x] 3.2 Agregar a la migración las reglas de notificación e intento, el estado calculado y la protección contra doble envío
- [x] 3.3 Reconstruir la base local y dejar en verde las pruebas nuevas y las existentes, incluida la migración sobre datos anteriores

## 4. Documentación y cierre

- [x] 4.1 Actualizar `DATA_MODEL.md`, `EVIDENCE_AND_STORAGE.md` y `NOTIFICATIONS.md`
- [x] 4.2 Ejecutar las verificaciones del proyecto, la verificación independiente y la revisión nativa

## 5. Remoto (requiere autorización)

- [ ] 5.1 Contar y revisar las filas existentes, comprobar con `db push --dry-run` y aplicar
