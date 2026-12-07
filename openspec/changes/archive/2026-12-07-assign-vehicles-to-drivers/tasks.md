## 1. Lecturas y acciones

- [x] 1.1 `lib/drivers/read.ts`: `findDriver` (cuenta de conductor + vehículos vigentes con ids) y vehículos asignables; nulo si no se puede leer, `undefined` si no existe o el id no es UUID
- [x] 1.2 `lib/drivers/actions.ts`: `assignVehicle` y `unassignVehicle` con comprobación de rol, validación y mensajes para repetida, viaje sin terminar, inexistente y sin permiso
- [x] 1.3 Pruebas de las acciones (un caso por escenario del spec)

## 2. Pantallas de Operaciones

- [x] 2.1 `app/ops/drivers/[id]/page.tsx` con los vehículos vigentes, formulario de asignar, botón de quitar y enlace a la cuenta
- [x] 2.2 El listado `/ops/drivers` enlaza cada conductor a su ficha
- [x] 2.3 Pruebas de la ficha y del listado (acceso por rol, 404, lista, vacío, fallo de lectura)

## 3. Perfil del conductor

- [x] 3.1 `components/role-profile.tsx` lee las asignaciones abiertas y muestra todos los vehículos; fallo de lectura es servicio no disponible
- [x] 3.2 Pruebas del perfil con el nuevo origen de datos (con vehículos, sin vehículos, fallo, otros roles)

## 4. Cierre

- [x] 4.1 Caso SQL en `vehicle_usage_test.sql`: Operaciones cierra una asignación bajo RLS y registra quién; un conductor no puede cerrarla
- [x] 4.2 `lint`, `format:check`, `typecheck`, `test` (696) y `build` en verde; mutación sobre acciones, lecturas, perfil y ficha (42 mutaciones, sin sobrevivientes)
- [x] 4.3 Evaluación de riesgo nativa (PR #48): riesgo medio, sin revisión debida
