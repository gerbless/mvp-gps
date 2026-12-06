## 1. Aislamiento por rol y cliente

- [x] 1.1 Escribir `supabase/tests/rls_isolation_test.sql` con la matriz de lectura y escritura de la auditoría, el catálogo de RLS y los permisos de los roles de la API, y verla fallar en los huecos
- [x] 1.2 Crear la migración con las políticas de solicitudes e incidencias y los cambios de permisos
- [x] 1.3 Ajustar las pruebas existentes que dependan de lo que se quita

## 2. Resolvedor del enlace público

- [x] 2.1 Escribir `supabase/tests/evidence_link_resolution_test.sql` con un caso por escenario y verla fallar
- [x] 2.2 Agregar `resolve_evidence_link` a la migración con sus permisos

## 3. Verificación y documentación

- [x] 3.1 Mutaciones de políticas, permisos y función, con 0 sobrevivientes
- [x] 3.2 Actualizar `AUTH_AND_ROLES.md` (incluida la guía para tablas nuevas), `CONVENTIONS.md`, `AGENTS.md`, `NOTIFICATIONS.md` y `ENVIRONMENT.md`
- [x] 3.3 Reconstruir la base local y dejar en verde todas las pruebas SQL, de concurrencia y de actualización, y las verificaciones del proyecto
- [x] 3.4 Verificación independiente y revisión nativa

## 4. Remoto (requiere autorización)

- [ ] 4.1 Leer los permisos actuales, comprobar con `db push --dry-run`, aplicar y verificar
