## 1. Funciones de formato

- [x] 1.1 `lib/vehicles/plate.ts`: `normalizePlate` (formato 5 a 8 alfanuméricos con separadores, mayúsculas) y patrón para el cliente
- [x] 1.2 `lib/phone.ts`: `normalizePhone` (escrituras chilenas comunes a formato internacional) y patrón para el cliente
- [x] 1.3 Pruebas de ambas funciones (un caso por escenario del spec, incluidos los límites)

## 2. Patente en vehículos

- [x] 2.1 `lib/vehicles/actions.ts` usa `normalizePlate` en el alta y la edición, con el mensaje que explica el formato
- [x] 2.2 `vehicle-form.tsx` declara el patrón y el mensaje; ajustar las pruebas de acciones y de páginas de vehículos

## 3. Teléfono en usuarios

- [x] 3.1 Alta de usuarios, perfil propio y edición de usuarios normalizan el teléfono antes de enviarlo y devuelven al formulario lo escrito
- [x] 3.2 Los tres formularios con teléfono declaran el patrón y un mensaje de formato
- [x] 3.3 Pruebas de las tres acciones y de los tres formularios

## 4. Cierre

- [x] 4.1 `lint`, `format:check`, `typecheck`, `test` (800+) y `build` en verde; mutación sobre las funciones, las acciones y los formularios (44 mutaciones, sin sobrevivientes)
- [x] 4.2 Revisión nativa del commit (PR #50): aprobada, sin bloqueantes
