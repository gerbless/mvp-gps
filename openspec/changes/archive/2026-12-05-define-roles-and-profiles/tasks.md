## 1. Base de datos (prueba primero)

- [x] 1.1 Escribir `supabase/tests/profiles_test.sql` con las reglas de perfiles y verlo fallar
- [x] 1.2 Migración: restricción de organización por rol y corte de perfiles desactivados en las funciones auxiliares
- [x] 1.3 Revisar las políticas RLS que no consultan `app_role()`

## 2. Aplicación (prueba primero)

- [x] 2.1 Lectura tipada del perfil en `lib/auth/`
- [x] 2.2 Portada: nombre y rol, y avisos de cuenta sin perfil, desactivada o servicio no disponible

## 3. Cierre

- [x] 3.1 Documentar las reglas y cómo asignar el primer perfil de Operaciones
- [x] 3.2 Verificar `db reset`, la prueba SQL, `lint`, `typecheck`, `test` y `build`
- [x] 3.3 Con autorización explícita, aplicar las migraciones al remoto y comprobarlas

## 4. Endurecimiento de permisos (prueba primero)

- [x] 4.1 Prueba `supabase/tests/api_permissions_test.sql` vista fallar
- [x] 4.2 Migración: excepciones, conductor activo, `search_path` y `TRUNCATE`
- [x] 4.3 Restaurar los espías de consola en las pruebas de la portada y documentar la consulta previa al remoto
- [x] 4.4 Reconocer al servidor por el rol en uso y vigilar el dueño de las tablas de `public`
