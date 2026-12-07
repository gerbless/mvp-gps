## 1. Ejecutor

- [x] 1.1 Prueba primero (`tests/run-all-report.test.ts`, corre en `pnpm test` sin base de datos): el ayudante `supabase/tests/lib/report.sh` con `CI` definida imprime el log completo de cada prueba fallida, y sin `CI`, con `CI` vacía o sin fallos no imprime nada; `run-all.sh` lo usa antes del resumen de fallos; observar el RED
- [x] 1.2 `supabase/tests/lib/report.sh` y su uso en `run-all.sh`: con `CI` definida, imprimir el log de cada prueba fallida antes del resumen; la prueba pasa y el resto de la salida no cambia

## 2. Workflow

- [x] 2.1 `tests/project-ci.test.ts` por jobs: `checks` conserva sus garantías y `database` ejecuta `pnpm install --frozen-lockfile`, arranca Supabase con el CLI del proyecto y `bash supabase/tests/run-all.sh`, sin secretos, sin `--remote` ni `--linked`, sin lista de pruebas, con acciones fijadas y plazo de 30 minutos; observar el RED
- [x] 2.2 `.github/workflows/ci.yml`: job `database` en paralelo a `checks`; la prueba pasa
- [x] 2.3 Simulación local: `supabase stop`, arrancar con los servicios del job y `run-all.sh` completo en verde; decidir la lista de servicios excluidos con esa evidencia

## 3. Documentación y cierre

- [x] 3.1 `ENVIRONMENT.md`: CI ejecuta el mismo `run-all.sh`, cómo reproducirlo en local y cómo ver el log de una prueba que falla; prueba de documentación si corresponde
- [x] 3.2 `lint`, `format:check`, `typecheck`, `test` y `build` en verde; `run-all.sh` completo; mutación sobre el cambio de `run-all.sh` y el workflow
- [x] 3.3 Evaluación de riesgo nativa (CI, ítem 5) y revisión si corresponde
- [x] 3.5 Seguimientos de la revisión: `RUN_ALL_TESTS_DIR` y pruebas del `run-all.sh` real contra un `docker` falso que atan el nombre del fallo con su log (R3-001); el diagnóstico del paso de plantillas (R4-001) ya sale por stderr (`clone_fail`) y no necesita código
- [x] 3.4 Primera ejecución en GitHub observada con `gh run watch` tras abrir el PR; resultado y tiempo anotados
