# Guía de prueba: vehículos, viaje activo e historial de uso (MVP-24)

Qué comprobar y cómo. Todo ocurre en la base de datos; todavía no hay pantallas para estas reglas (llegan en E4 y E6).

## 1. Recorrido completo en local (recomendado)

Un solo script ejecuta la historia completa dentro de una transacción que se deshace al final, así que no deja datos.

```bash
node_modules/.bin/supabase db start
node_modules/.bin/supabase db reset
docker exec -i supabase_db_mvp-gps psql -U postgres -d postgres < logitrack_docs/docs/vehicle_usage_walkthrough.sql
node_modules/.bin/supabase stop
```

Cada bloque `==` imprime lo que ocurre. Los `ERROR:` marcados abajo son esperados: son la base rechazando algo.

| Paso | Qué hace                                                                      | Resultado esperado                                                                             |
| ---- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1    | Asigna dos camiones a Ana y uno de ellos también a Beto                       | Tres asignaciones abiertas; un camión compartido                                               |
| 2    | Crea un viaje de Ana con un camión que no tiene asignado                      | El camión queda asignado a Ana solo, con origen `viaje`                                        |
| 3    | Agenda dos viajes de Ana y acepta uno; intenta aceptar el otro                | Falla con `trips_one_active_per_driver`                                                        |
| 4    | Intenta cambiar el camión de un viaje aceptado y quitar su asignación         | `driver and vehicle are fixed once the trip is accepted` y `an unfinished trip uses this assignment` |
| 5    | Entrega el primer viaje y acepta el segundo                                   | Ahora sí se puede aceptar                                                                      |
| 6    | Consulta el historial                                                         | Ana usó EF-789 de Bodega Central a Obra Norte, con inicio, fin y `entregado`; el segundo uso sigue abierto |
| 7    | Cambia el nombre y la dirección del sitio de destino                          | El historial conserva el nombre y la dirección de cuando se aceptó el viaje                    |
| 8    | Lleva un viaje a `no_entregado` y trata de cerrarlo                           | `only a delivered trip can be closed`; su uso queda `no_entregado`                             |
| 9    | Intenta borrar o editar el historial                                          | `usage history cannot be rewritten` y `assignment history can only be closed`                  |

## 2. Pruebas automáticas

Con la base local levantada (`supabase db start` y `supabase db reset`):

```bash
for f in api_permissions masters onboarding own_profile profiles user_administration vehicle_usage; do
  docker exec -i supabase_db_mvp-gps psql -q -U postgres -d postgres < supabase/tests/${f}_test.sql
done
bash supabase/tests/vehicle_usage_concurrency_test.sh
docker exec -i supabase_db_mvp-gps psql -q -U postgres -d postgres < supabase/tests/state_machine_test.sql
```

Cada archivo imprime `ALL ... CHECKS PASSED`. `state_machine_test.sql` va último, deja datos y debe mostrar exactamente 5 líneas `ERROR`.

## 3. Estado en producción (solo lectura)

Las migraciones `20261206010000` y `20261206011000` están aplicadas en `logitrack-mvp`. Se puede comprobar sin modificar nada:

```bash
node_modules/.bin/supabase migration list --remote
node_modules/.bin/supabase db query --remote --read-only "select count(*) from driver_vehicle_assignments"
```

En producción hay un conductor y ningún viaje, así que las tablas nuevas están vacías hasta que se usen. No conviene crear viajes de prueba en producción: el historial no se puede borrar.

## 4. Qué cubre y qué no

- Cubre: reglas de la base (asignación, un viaje activo por conductor y por camión, un camión por viaje, historial inmutable, solo un viaje entregado se cierra).
- No cubre todavía: pantallas para asignar camiones o ver el historial, y el rol conductor leyendo el historial desde la app (E4, E6 y MVP-28).
