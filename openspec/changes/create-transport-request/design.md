## Context

`transport_requests` y `request_contacts` existen con RLS: el Cliente inserta solo para su organización, con `status = 'enviada'`, firmando él y con sitios propios; Operaciones puede todo. El contacto no admite nombre o teléfono en blanco. No hay función de creación: hacerlo desde el cliente con inserciones sueltas no es atómico y deja las reglas de datos sin dueño. Las acciones con efectos viven en el servidor (AGENTS.md) y el proyecto ya usa funciones de base llamadas con `supabase.rpc` desde acciones de servidor (`admin_update_user`, `update_own_profile`).

## Decisions

- **Una función `create_transport_request` de la base, `security invoker`.** Corre con la sesión de quien llama, así RLS (la política de inserción del Cliente y `for all` de Operaciones) sigue siendo la autoridad y la función solo añade reglas de datos. Parámetros: clave de creación, cliente (solo Operaciones), origen (sitio o dirección), destino (sitio o dirección), fecha de retiro, carga y los contactos como `jsonb`. Devuelve el id de la solicitud.
- **Reglas de la función**, cada una con su código para que la acción la explique: cliente obligatorio para Operaciones y ajeno para el Cliente (`LT401`); carga de 1 a 1000 caracteres visibles (`LT402`); fecha de retiro futura (`LT403`); origen y destino con un sitio o una dirección de hasta 200 caracteres, uno solo de los dos, y el sitio del mismo cliente (`LT404`, `LT405`); exactamente un responsable de origen, uno de destino y de 1 a 5 avisos, cada uno con nombre de hasta 120 caracteres y teléfono en formato internacional (`LT406`). La creación de solicitud y contactos es una sola sentencia de la función, así que falla entera o queda entera.
- **Idempotencia.** `creation_key uuid` nula (las solicitudes existentes no la tienen) con índice único parcial `(created_by, creation_key)`. La página genera una clave al mostrarse y la lleva oculta en el formulario; un reintento con la misma clave devuelve la solicitud ya creada sin duplicar nada ni cambiarla. Si dos intentos llegan a la vez, el índice decide y el perdedor lee la solicitud ganadora.
- **Hora en Santiago.** El navegador entrega `datetime-local` sin zona. `lib/time/santiago.ts` lo interpreta en `America/Santiago` con `Intl.DateTimeFormat` (sin dependencias) y lo pasa a UTC; una hora que no existe por el cambio de horario se rechaza como inválida y una ambigua toma la primera. La base solo guarda y compara instantes.
- **Teléfono.** La acción normaliza con `normalizePhone` antes de enviar; la función exige el formato internacional y su mensaje explica el formato.
- **Un formulario, dos pantallas.** Un componente de formulario compartido (`components/request-form.tsx`); la página del Cliente le pasa sus sitios y la de Operaciones todos los clientes y sitios, y el formulario muestra los sitios del cliente elegido. Las páginas comprueban el rol y la base lo vuelve a comprobar.
- **Contactos de aviso dinámicos.** Los campos se llaman `avisoName1..5` y `avisoPhone1..5`; el formulario muestra de 1 a 5 filas y conserva lo escrito si hay un error.
- **Después de crear.** Como el listado es MVP-35, la pantalla confirma «Solicitud enviada.» y deja el formulario vacío con una clave nueva.

## Risks

- Es una migración: aditiva (columna nula, índice parcial, función nueva), sin tocar datos. Se prueba en SQL con aislamiento por cliente, idempotencia y atomicidad.
- La función es `security invoker`: si una política cambiara, la función heredaría el cambio. Los casos SQL fijan el comportamiento del Cliente y de Operaciones.
- Una zona horaria mal convertida corre la hora de retiro: la conversión se prueba en los dos cambios de horario del año y en un día normal.
- La fecha «futura» se mide con el reloj del servidor de base: una solicitud para dentro de segundos puede quedar justo en el límite.
