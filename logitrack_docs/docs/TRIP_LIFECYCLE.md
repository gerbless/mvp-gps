# Ciclo de vida del viaje — LogiTrack MVP

Cubre las épicas **E5 (Solicitudes)** y **E6 (Viajes)**. Es el corazón del sistema.

## De la solicitud al viaje

Estados de la **solicitud** (`request_status`):

```
enviada → aprobada → en_ejecucion → completada
   │           │
   │           └→ (genera 1+ viajes)
   └→ rechazada (con motivo)
        cancelada (antes de aprobación; después lo coordina Operaciones)
```

- El cliente puede cancelar solo antes de la aprobación.
- Una solicitud aprobada genera **uno o más viajes** en estado `pendiente`.
- La solicitud se marca `completada` cuando todos sus viajes finalizan.

## Máquina de estados del viaje

```mermaid
stateDiagram-v2
    [*] --> pendiente
    pendiente --> asignado: Operaciones asigna conductor+vehículo
    pendiente --> cancelado: Operaciones (motivo)
    asignado --> aceptado: Conductor acepta
    asignado --> pendiente: Conductor rechaza (motivo)
    asignado --> cancelado: Operaciones (motivo)
    aceptado --> en_origen: Conductor marca llegada a origen
    en_origen --> en_transito: Evidencia de salida capturada
    en_transito --> en_destino: Conductor marca llegada a destino
    en_transito --> no_entregado: Operaciones (requiere incidencia)
    en_destino --> entregado: Evidencia de entrega + firmante
    en_destino --> no_entregado: Operaciones (requiere incidencia)
    entregado --> cerrado: Operaciones revisa y cierra
    cerrado --> [*]
    cancelado --> [*]
    no_entregado --> [*]
```

## Tabla de transiciones

| Transición | Responsable | Condición |
|---|---|---|
| pendiente → asignado | Operaciones | Conductor y vehículo válidos (activos) |
| asignado → aceptado | Conductor | Confirmación explícita |
| asignado → pendiente | Conductor | Rechazo con motivo |
| aceptado → en_origen | Conductor | Marca llegada a origen |
| en_origen → en_transito | Conductor | Evidencia mínima de salida capturada (o excepción) |
| en_transito → en_destino | Conductor | Marca llegada a destino → dispara aviso de llegada + alerta web a Operaciones |
| en_destino → entregado | Conductor | Evidencia de entrega: foto del documento firmado + nombre del firmante (o excepción) |
| entregado → cerrado | Operaciones | Revisa evidencia; puede pedir otra foto sin borrar la original |
| (antes de salida) → cancelado | Operaciones | Motivo obligatorio |
| en_transito/en_destino → no_entregado | Operaciones | Requiere incidencia registrada |

La máquina vive en la base. El mapa de transiciones está en **un solo lugar**, `trip_transition_rule(desde, hacia)`, que dice quién hace cada una y si exige motivo; lo leen la validación del salto (`validate_trip_transition`) y la guarda del responsable (`guard_trip_transition_actor`). Cada transición inserta una fila en `trip_events` (append-only) con estado anterior, nuevo, actor, origen, hora y motivo. La inserta la base por trigger, así que nadie más la repite.

### Mover un viaje (MVP-38)

La API es la función SQL `transition_trip(viaje, estado_destino, motivo)`; no hay Edge Function porque la regla no tiene efectos fuera de la base. Devuelve el estado final.

- **Quién**: Operaciones (`pendiente → asignado`, cancelar, `no_entregado`, cerrar) y el conductor del viaje (aceptar, rechazar, y las marcas de origen, tránsito, destino y entrega). El cliente no mueve viajes. Quien no corresponde recibe `42501`, también si actualiza la tabla directamente: la guarda mira la sesión, no la función por la que entró.
- **Motivo**: obligatorio al cancelar y al rechazar (`LT603`); se guarda recortado en `trip_events.reason` y es nulo en los demás eventos.
- **No entregado**: exige una incidencia del viaje (`LT604`).
- **Asignación**: asignar (`pendiente → asignado`) pasa por `assign_trip`, y rechazar una asignación (`asignado → pendiente`) por la app del conductor; ninguna por esta función (`LT602`).
- **Reintentos**: pedir el estado que el viaje ya tiene devuelve ese estado sin duplicar el evento ni exigir rol ni motivo. El viaje se bloquea durante la llamada, así que dos llamadas a la vez se ordenan.
- **Sin sesión**: el dueño de la base y el rol de servicio no pasan por la guarda del responsable; solo rige el mapa.

Errores: `42501` sin permiso, `LT601` viaje inexistente, `LT602` pertenece a la asignación, `LT603` falta el motivo, `LT604` falta la incidencia.

### Asignar conductor y vehículo (MVP-39)

La API es la función SQL `assign_trip(viaje, conductor, vehículo)`; solo la ejecuta Operaciones (`42501` para los demás). Devuelve `asignado`.

- **Estados**: un viaje `pendiente` pasa a `asignado`; uno `asignado` puede cambiar el par hasta que el conductor acepta, sin cambiar de estado ni dejar otro evento, y la asignación anterior queda cerrada en `trip_assignments`. Desde `aceptado` o en cualquier otro estado, `LT702`.
- **Recursos activos**: el conductor debe ser un perfil activo de rol `conductor` (`LT703`) y el vehículo debe estar activo (`LT704`). Lo exige la guarda `trips_resources_guard`, así que vale también para un `UPDATE` directo y para el dueño de la base. Solo actúa cuando el par cambia o el viaje entra en `asignado`: un viaje cuyo recurso se desactivó después sigue su curso mientras su par no cambie.
- **Reintentos**: asignar el par que el viaje ya tiene devuelve `asignado` sin escribir. El viaje se bloquea durante la llamada, así que dos asignaciones a la vez se ordenan.
- **Disponibles** (lo que ofrece `/ops/trips`): activos y sin otro viaje activo (`aceptado` a `en_destino`). Es un filtro de la pantalla: la base permite programar varios viajes a un conductor y al aceptar rige la unicidad de viaje activo.
- **El conductor lo ve** por la política `trips_conductor_select` en cuanto el viaje queda a su nombre.

Errores: `42501` sin permiso, `LT701` viaje inexistente, `LT702` estado no asignable, `LT703` conductor no válido, `LT704` vehículo no válido.

### Conductor y vehículo (MVP-24)

La base garantiza, aunque dos acciones lleguen a la vez:

- Desde `asignado`, el viaje tiene conductor y un solo vehículo. Si el conductor no lo tenía asignado, se le asigna.
- Un conductor puede tener varios viajes programados, pero no acepta otro sin finalizar el activo (`aceptado` a `en_destino`). Un vehículo tampoco está en dos viajes activos.
- `entregado` y `no_entregado` finalizan el viaje. Solo un viaje `entregado` se puede cerrar: uno no entregado jamás cuenta como entregado.
- Desde `aceptado` no se cambian conductor ni vehículo.
- Cada aceptación abre un registro en `vehicle_usage`, con origen y destino, que se cierra al finalizar.

### Historial del viaje (MVP-25)

- Crear un viaje y cada cambio de estado dejan un evento: `origen = 'system'` y el actor es `auth.uid()`. Si la transición la hace el rol de servicio, el actor queda nulo. Un evento puede traer el motivo de la transición (`reason`).
- Una transición rechazada no deja evento.
- `trip_assignments` guarda quién tuvo asignado el viaje y cuándo: se reasigna antes de aceptar sin perder la historia. Desde `aceptado` no cambia.

## Detalle del viaje y cronología (MVP-40)

- `/ops/trips` enlaza el código de cada viaje a `/ops/trips/[id]`, el detalle para Operaciones (el `requireRole` es comodidad: el aislamiento lo da la RLS).
- **Cabecera**: código, estado, cliente, ruta, retiro (enlace a la solicitud), conductor y vehículo; «Sin asignar» si aún no los tiene.
- **Cronología**: los eventos de `trip_events` del más antiguo al más reciente (desempate por `id`), con la hora de Santiago, el cambio de estado, quién lo hizo (o «Sistema» si no fue una persona) y el motivo si lo hay. El primer evento se lee «Viaje creado · Pendiente». Hasta 200 eventos; la pantalla avisa si llega al tope.
- **Evidencia**: las filas de `evidence` agrupadas por etapa (salida, ruta, llegada, entrega; una etapa desconocida va al final), con tipo, hora y, en la entrega, quién firmó. Hasta 200 archivos.
- Cada lectura falla por separado: si no se pueden leer los eventos o la evidencia, esa sección lo dice («No pudimos leer…») sin ocultar el resto y sin confundirlo con «aún no tiene». Un viaje inexistente o un id mal formado es 404; una lectura fallida del viaje es «Servicio no disponible».
- Sin migración: son lecturas bajo las políticas existentes (`trip_events_ops_select`, `evidence_ops_select`, `evidence_ops_read`). `supabase/tests/trip_detail_access_test.sql` fija quién ve qué: Operaciones todo, el cliente y el conductor del viaje lo suyo y los demás nada.

## Reglas de negocio (implementar en servidor)

| ID | Regla |
|---|---|
| RB-01 | Toda lectura/escritura respeta el aislamiento por cliente (RLS). |
| RB-02 | El cliente solo ve datos de su organización. |
| RB-03 | Una solicitud aprobada origina uno o más viajes; el viaje es la unidad de ejecución. |
| RB-04 | No asignar recursos inactivos. |
| RB-05 | Una excepción requiere permiso, motivo, autor y fecha; queda auditada. Declara la regla que libera (`salida` o `entrega`), solo libera esa, la autoriza un perfil activo de Operaciones a su propio nombre y no se modifica ni se borra. |
| RB-06 | Un viaje solo está aceptado si el conductor lo confirma. |
| RB-07 | Sin evidencia mínima de salida no se marca `en_transito`, salvo excepción. |
| RB-08 | La evidencia no se sobrescribe ni se borra por usuarios. |
| RB-09 | El aviso de llegada se envía al registrarse y alerta a Operaciones; salida y entrega, al terminar de subir su evidencia. |
| RB-10 | Cada transición registra estado anterior/nuevo, actor, hora y origen. |
| RB-11 | Reintentos no duplican viajes, archivos, eventos ni mensajes (idempotencia). Un viaje lleva una clave de creación (`creation_key`, única e inmutable) que el creador repite en cada intento; una clave repetida significa «ya existe». |
| RB-13 | Fechas en UTC; se muestran en la zona configurada (America/Santiago). |
| RB-18 | Se registra el nombre de quien firma; si no hay firma, incidente + excepción autorizada. |

## Incidencias y excepciones

- **Incidencia**: hecho registrado durante el viaje (p. ej. daño, responsable ausente). Puede ser requisito para pasar a `no_entregado`.
- **Excepción**: autorización de Operaciones para saltarse una regla (p. ej. entregar sin documento firmado). Queda auditada (regla, autor, motivo, fecha) en `trip_exceptions`. Una excepción de `salida` no libera la entrega y al revés.

### Registrar incidencias y autorizar excepciones (MVP-41)

Las dos tablas se escriben **solo** por funciones `security definer`; la API (`authenticated`, `anon`) solo las lee, y los `INSERT`, `UPDATE` y `DELETE` directos devuelven `42501`.

- `register_incident(viaje, tipo, descripcion, clave)`: la ejecutan Operaciones y el conductor del viaje (a otro conductor le responde `LT801`, como si el viaje no existiera). El autor es quien llama y la hora la pone el servidor. Una `clave` repetida en el mismo viaje devuelve la incidencia ya registrada (`incidents.client_key`, única por viaje); sin clave cada llamada es una incidencia.
- `authorize_exception(viaje, regla, motivo)`: solo Operaciones activa. Hay a lo más una excepción por viaje y regla (`trip_exceptions_trip_rule_key`): autorizar de nuevo la misma regla devuelve la primera sin cambiar su motivo, también con dos llamadas a la vez.
- Una incidencia es de solo agregar (no se modifica ni se borra) y su tipo y descripción no pueden ir vacíos. Un viaje `cerrado`, `cancelado` o `rechazado` no recibe incidencias ni excepciones.

| Código | Significado |
|---|---|
| `LT801` | El viaje no existe (o es de otro conductor). |
| `LT802` | El viaje está cerrado, cancelado o rechazado. |
| `LT803` | Incidencia sin tipo o sin descripción. |
| `LT804` | Regla de excepción desconocida (solo `salida` y `entrega`). |
| `LT316` | Excepción sin motivo (la guarda que ya existía). |
| `LT805` | La migración se detuvo: ya había excepciones repetidas por viaje y regla; hay que decidir a mano cuál queda. |

En `/ops/trips/[id]` Operaciones ve las secciones «Incidencias» y «Excepciones», cada una con su formulario mientras el viaje siga abierto; las excepciones vigentes también aparecen junto al estado, y incidencias y excepciones se mezclan por hora con los cambios de estado en la cronología. El formulario de incidencias lleva una clave que genera el servidor en cada render de la página, así que enviarlo dos veces registra una sola incidencia. El formulario de excepciones ofrece solo las reglas aún no autorizadas. Cada lectura falla por separado y lo dice. La pantalla del conductor para registrar incidencias queda para E7: la función ya lo permite.
- **Nacimiento del viaje**: quien crea un viaje por la API (Operaciones con su sesión o el servidor) lo crea `pendiente`; los demás estados se alcanzan por transición. Solo el dueño de la base (migraciones, SQL directo, datos de prueba) puede insertar en otro estado.

## Cierre

Operaciones revisa la evidencia de un viaje `entregado` y lo pasa a `cerrado`. Puede solicitar una nueva foto; la original no se borra (se agrega una nueva fila en `evidence`).

## Notas para agentes

- Las transiciones válidas viven solo en `trip_transition_rule`; para cambiar el mapa se cambia ahí, y la prueba `trip_transitions_test.sql` lo compara con la tabla de arriba.
- El `code` del viaje (p. ej. `V-0231`) se genera al crear el viaje; definir una secuencia o patrón estable.
- Los avisos se disparan desde las transiciones correspondientes (ver `NOTIFICATIONS.md`), nunca desde el cliente.
