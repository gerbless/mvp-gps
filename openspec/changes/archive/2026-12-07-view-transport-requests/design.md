## Context

`transport_requests` y `request_contacts` ya tienen RLS: el Cliente lee solo las de su organización y Operaciones todas. Los sitios y los clientes que una solicitud nombra también se leen con la sesión de quien mira (el Cliente ve su organización; Operaciones, todo). Los datos del listado y del detalle caben en una sola lectura con tablas relacionadas.

## Decisions

- **Una lectura con relaciones.** `listRequests` y `findRequest` piden la solicitud con el nombre del cliente y de los sitios (`clients(name)`, `origin:sites!origin_site_id(name, address)`, `destination:sites!destination_site_id(name, address)`) y, en el detalle, `request_contacts(role, name, phone)`. La base decide qué filas y relaciones se ven; si un sitio no se puede leer, la relación llega nula y la pantalla muestra solo la dirección escrita o «Sitio no disponible».
- **Fallo no es vacío.** Una lectura que falla devuelve `null` (aviso de servicio no disponible), distinto de una lista vacía; `undefined` en el detalle significa que no existe o no se ve.
- **Estados.** `lib/requests/status.ts` define los seis estados con su etiqueta en español y un orden fijo, y valida el filtro `?estado=`. Un valor desconocido no filtra.
- **Fechas.** `lib/time/format.ts` escribe un instante en hora de Santiago (`dd-mm-aaaa hh:mm`) con `Intl`, el mismo huso que usa el formulario; la base guarda UTC.
- **Límite.** Hasta 100 solicitudes, ordenadas por creación descendente (`LIMIT` en la consulta). Si la lectura trae 100, la pantalla avisa que muestra las 100 más nuevas. El límite es una constante.
- **Compartir pantallas.** Un componente de listado y uno de detalle sirven a las dos áreas; cada página comprueba su rol y le pasa su base (`/cliente/requests` o `/ops/requests`) y si muestra el cliente. La base repite la comprobación en cada lectura.
- **Estado como distintivo.** Texto con color suave por estado, siempre con la etiqueta escrita: el color no es la única señal.
- **Id inválido.** Un id que no es UUID responde «no encontrada» sin consultar la base.

## Risks

- Solo lectura sin cambios de esquema: el riesgo es que un cambio de política deje a alguien ver de más. Las pruebas fijan que el Cliente solo lee lo suyo en SQL y que cada pantalla comprueba el rol.
- La relación `clients(name)` depende de la política de lectura de clientes; si falla, la pantalla muestra el listado sin nombre en vez de fallar entero.
