## 1. Pruebas primero (deben fallar)

- [x] 1.1 `supabase/tests/trip_detail_access_test.sql`: Operaciones lee eventos, evidencia y objetos de cualquier viaje; el cliente y el conductor del viaje leen los suyos; un cliente o conductor ajeno no lee eventos, filas ni objetos
- [x] 1.2 Tests de `lib/trips/detail.ts`: viaje encontrado, inexistente (`undefined`), fallo (`null`), eventos en orden con autor y motivo, evidencia por etapa, URL firmada y archivo no firmable
- [x] 1.3 Tests de la pantalla: enlace desde el listado, cabecera, cronología con hora de Santiago, evidencia con enlaces, estados vacíos y de error por sección, 404

## 2. Lecturas y pantalla

- [x] 2.1 `lib/trips/detail.ts` (`findTrip`, `listTripEvents`, `listTripEvidence` con URLs firmadas) y etiquetas de etapa y tipo
- [x] 2.2 Componentes de detalle (cabecera, cronología, evidencia) y `app/ops/trips/[id]/page.tsx`
- [x] 2.3 El código del listado enlaza al detalle

## 3. Cierre

- [x] 3.1 `TRIP_LIFECYCLE.md` (detalle y cronología) y `EVIDENCE_AND_STORAGE.md` (URL firmada de Operaciones); comando de la prueba nueva en `ENVIRONMENT.md`
- [x] 3.2 `lint`, `format:check`, `typecheck`, `test` y `build` en verde; `run-all.sh` completo en verde
- [x] 3.3 Evaluación de riesgo nativa (ítem 2) y revisión si corresponde

## 4. Entrega

- [x] 4.1 Commit y PR (no hay migración que aplicar al remoto)
- [x] 4.2 Archivar el cambio, comentar y cerrar MVP-40 en Jira
