## Why

Las solicitudes de transporte son el punto de partida de todo el recorrido (E5), pero hoy no hay ninguna pantalla ni acción para crearlas. La base tiene las tablas y el aislamiento por cliente, pero una solicitud son varias filas (la solicitud y sus contactos) y nada garantiza que se creen juntas, que haya al menos un contacto de aviso, que el origen y el destino sean un sitio guardado o una dirección (uno solo) ni que un doble toque en el teléfono no cree dos solicitudes. Sin esto la demo no puede empezar.

## What Changes

- **Función en la base `create_transport_request`**: crea la solicitud y sus contactos en una sola operación, con los permisos de quien llama (RLS sigue decidiendo). Exige un aviso o más (hasta 5), un responsable de origen y uno de destino, origen y destino con un sitio guardado o una dirección (uno solo, y el sitio del mismo cliente), una fecha de retiro futura, la descripción de carga y teléfonos en formato internacional. Es idempotente: una clave de creación única por persona hace que un reintento devuelva la misma solicitud. Requiere una migración que añade la columna `creation_key` y su índice único.
- **Formulario de nueva solicitud**, pensado para el teléfono (una columna, controles grandes), en `/cliente/requests/new` y `/ops/requests/new` con el mismo formulario. El Cliente crea para su organización; Operaciones elige el cliente. Origen y destino permiten elegir un sitio guardado u otra dirección. La fecha y la hora se escriben en horario de Santiago y se guardan en UTC. Los contactos de aviso se agregan y se quitan (de 1 a 5).
- **Acción de servidor `createRequest`**: valida los campos obligatorios con mensajes claros y conserva lo escrito, normaliza los teléfonos, convierte la hora de Santiago a UTC y traduce las respuestas de la base.
- La navegación de Cliente y de Operaciones suma «Nueva solicitud».
- Fuera de alcance: el listado de solicitudes (MVP-35), aprobar y rechazar (MVP-36), generar viajes (MVP-37), notificaciones, y editar o cancelar solicitudes.

## Capabilities

### New Capabilities
- `request-form`: crear una solicitud de transporte desde el teléfono, para Cliente y Operaciones, con validación, sitios guardados o direcciones nuevas y contactos de aviso.

### Modified Capabilities
- `request-rules`: la base crea la solicitud y sus contactos de forma atómica, exige las reglas de datos de una solicitud nueva y es idempotente ante reintentos.

## Impact

- Migración nueva (función, columna `creation_key` e índice único); caso SQL de la función en `supabase/tests`.
- Código nuevo en `lib/requests/`, `lib/time/`, `components/` y `app/cliente/requests/new`, `app/ops/requests/new`; cambio menor en `lib/auth/areas.ts`.
- Pruebas de la función SQL, la conversión de hora, la acción y las dos páginas.
- La migración es aditiva (columna nula, índice parcial, función nueva): no cambia ni borra datos existentes. Nada se aplica a la base remota sin autorización explícita.
