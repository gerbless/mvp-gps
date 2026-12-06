# rls-isolation Specification

## Purpose
TBD - created by archiving change harden-rls. Update Purpose after archive.
## Requirements
### Requirement: RLS en toda tabla de negocio
Toda tabla de `public` SHALL tener Row Level Security habilitado.

#### Scenario: Tabla sin RLS
- **WHEN** existe una tabla en `public` sin RLS
- **THEN** la prueba de catálogo falla

### Requirement: Criterio para tablas nuevas
La documentación del proyecto SHALL exigir que toda tabla nueva decida su RLS, sus permisos y sus políticas según el dato que guarda y quién lo usa, con las mismas reglas que este cambio.

#### Scenario: Guía de diseño
- **WHEN** alguien crea una tabla en `public`
- **THEN** `AUTH_AND_ROLES.md` le indica qué decidir: sensibilidad del dato, quién lo lee, quién lo escribe y por qué camino, inmutabilidad y vínculo con el cliente o el conductor

#### Scenario: Definition of Done
- **WHEN** se revisa el trabajo de una tarea que agrega una tabla
- **THEN** `CONVENTIONS.md` y `AGENTS.md` piden RLS, permisos y una prueba de aislamiento como parte de terminar

### Requirement: Lectura por rol y cliente
Operaciones SHALL ver todas las filas de negocio; un cliente SHALL ver solo las de su organización; un conductor SHALL ver solo sus viajes y la evidencia, los eventos y el vehículo de esos viajes; y quien no tiene sesión ni perfil activo SHALL no ver nada.

#### Scenario: Operaciones
- **WHEN** Operaciones consulta clientes, solicitudes, viajes, evidencia y bodega
- **THEN** ve las filas de todos los clientes

#### Scenario: Cliente
- **WHEN** el cliente A consulta solicitudes, viajes, eventos, evidencia y bodega
- **THEN** ve solo las de su organización y ninguna del cliente B

#### Scenario: Conductor
- **WHEN** el conductor A consulta viajes, eventos y evidencia
- **THEN** ve solo los de sus viajes y ninguno del conductor B

#### Scenario: Identificador ajeno
- **WHEN** un cliente o un conductor consulta por el identificador de un viaje ajeno
- **THEN** no obtiene filas

#### Scenario: Sin sesión
- **WHEN** quien no ha iniciado sesión consulta cualquier tabla de negocio
- **THEN** no obtiene filas o la base le niega el acceso

#### Scenario: Perfil desactivado
- **WHEN** un usuario con perfil desactivado consulta viajes y solicitudes
- **THEN** no obtiene filas

### Requirement: Escritura acotada
Un cliente SHALL escribir solo solicitudes y contactos de su organización; un conductor SHALL escribir solo evidencia e incidencias de sus viajes; y nadie SHALL actualizar ni borrar evidencia.

#### Scenario: Solicitud para otro cliente
- **WHEN** un cliente crea una solicitud para otra organización
- **THEN** la base lo rechaza

#### Scenario: Contacto en una solicitud ajena
- **WHEN** un cliente agrega un contacto a una solicitud de otra organización
- **THEN** la base lo rechaza

#### Scenario: Evidencia en un viaje ajeno
- **WHEN** un conductor sube evidencia a un viaje de otro conductor
- **THEN** la base lo rechaza

#### Scenario: Cambiar el viaje o el perfil propio
- **WHEN** un cliente o un conductor actualiza un viaje, o su propio rol
- **THEN** no cambia ninguna fila

### Requirement: Solicitudes del cliente
Un cliente SHALL crear solicitudes solo en estado enviada, sin motivo de rechazo y con sitios de su propia organización.

#### Scenario: Solicitud ya aprobada
- **WHEN** un cliente crea una solicitud con estado aprobada
- **THEN** la base lo rechaza

#### Scenario: Solicitud con motivo de rechazo
- **WHEN** un cliente crea una solicitud enviada con motivo de rechazo
- **THEN** la base lo rechaza

#### Scenario: Sitio de otra organización
- **WHEN** un cliente crea una solicitud cuyo sitio de origen o de destino pertenece a otra organización
- **THEN** la base lo rechaza

#### Scenario: Solicitud normal
- **WHEN** un cliente crea una solicitud para su organización sin indicar estado
- **THEN** se acepta como enviada

#### Scenario: Operaciones crea en otro estado
- **WHEN** Operaciones crea una solicitud aprobada
- **THEN** se acepta

### Requirement: Autoría de las incidencias
Un conductor SHALL registrar incidencias en sus viajes solo a su propio nombre.

#### Scenario: Incidencia a nombre de otro
- **WHEN** un conductor registra una incidencia de su viaje con otro conductor como autor
- **THEN** la base lo rechaza

#### Scenario: Incidencia propia
- **WHEN** un conductor registra una incidencia de su viaje a su nombre
- **THEN** se acepta

### Requirement: Permisos mínimos de los roles de la API
`anon` SHALL no tener permisos sobre las tablas de `public`, y `service_role` SHALL no poder vaciarlas con `TRUNCATE`, también en las tablas que se creen después.

#### Scenario: Permisos de anon
- **WHEN** se revisan los permisos de `anon` sobre las tablas de `public`
- **THEN** no tiene ninguno

#### Scenario: TRUNCATE de service_role
- **WHEN** `service_role` intenta vaciar una tabla de negocio
- **THEN** la base le niega el permiso

#### Scenario: Tabla nueva
- **WHEN** se crea una tabla en `public`
- **THEN** `anon` no recibe permisos y `service_role` no recibe `TRUNCATE`

#### Scenario: Escrituras de service_role
- **WHEN** `service_role` inserta, actualiza o borra filas de una tabla de negocio
- **THEN** sigue pudiendo hacerlo, sujeto a los triggers

