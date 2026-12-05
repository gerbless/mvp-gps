-- 20261204213808_rls_policies.sql
-- Row Level Security. La service_role (Edge Functions) omite RLS.
-- Reglas: operaciones ve/gestiona todo; cliente solo su client_id;
-- conductor solo sus viajes asignados.

-- Habilitar RLS en todas las tablas de negocio
alter table clients               enable row level security;
alter table profiles              enable row level security;
alter table sites                 enable row level security;
alter table vehicles              enable row level security;
alter table drivers               enable row level security;
alter table transport_requests    enable row level security;
alter table request_contacts      enable row level security;
alter table trips                 enable row level security;
alter table trip_events           enable row level security;
alter table incidents             enable row level security;
alter table trip_exceptions       enable row level security;
alter table evidence              enable row level security;
alter table evidence_links        enable row level security;
alter table link_accesses         enable row level security;
alter table notifications         enable row level security;
alter table notification_attempts enable row level security;
alter table warehouse_entries     enable row level security;
alter table warehouse_entry_events enable row level security;
alter table warehouse_dispatches  enable row level security;
alter table trip_positions        enable row level security;

-- ---------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------
create policy profiles_select_own on profiles
  for select using (id = auth.uid());
create policy profiles_ops_select on profiles
  for select using (app_role() = 'operaciones');
create policy profiles_ops_write on profiles
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');

-- ---------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------
create policy clients_ops_all on clients
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy clients_cliente_select on clients
  for select using (app_role() = 'cliente' and id = app_client_id());

-- ---------------------------------------------------------------------
-- sites
-- ---------------------------------------------------------------------
create policy sites_ops_all on sites
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy sites_cliente_select on sites
  for select using (app_role() = 'cliente' and client_id = app_client_id());

-- ---------------------------------------------------------------------
-- vehicles
-- ---------------------------------------------------------------------
create policy vehicles_ops_all on vehicles
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy vehicles_conductor_select on vehicles
  for select using (
    app_role() = 'conductor'
    and id = (select assigned_vehicle_id from drivers where id = auth.uid())
  );

-- ---------------------------------------------------------------------
-- drivers
-- ---------------------------------------------------------------------
create policy drivers_ops_all on drivers
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy drivers_conductor_select on drivers
  for select using (app_role() = 'conductor' and id = auth.uid());

-- ---------------------------------------------------------------------
-- transport_requests
-- ---------------------------------------------------------------------
create policy requests_ops_all on transport_requests
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy requests_cliente_select on transport_requests
  for select using (app_role() = 'cliente' and client_id = app_client_id());
create policy requests_cliente_insert on transport_requests
  for insert with check (
    app_role() = 'cliente'
    and client_id = app_client_id()
    and created_by = auth.uid()
  );

-- ---------------------------------------------------------------------
-- request_contacts
-- ---------------------------------------------------------------------
create policy request_contacts_ops_all on request_contacts
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy request_contacts_cliente_select on request_contacts
  for select using (
    app_role() = 'cliente'
    and exists (
      select 1 from transport_requests r
      where r.id = request_id and r.client_id = app_client_id()
    )
  );
create policy request_contacts_cliente_insert on request_contacts
  for insert with check (
    app_role() = 'cliente'
    and exists (
      select 1 from transport_requests r
      where r.id = request_id and r.client_id = app_client_id()
    )
  );

-- ---------------------------------------------------------------------
-- trips  (transiciones vía Edge Function/service_role; aquí solo lectura
-- para cliente/conductor y gestión para operaciones)
-- ---------------------------------------------------------------------
create policy trips_ops_all on trips
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy trips_cliente_select on trips
  for select using (app_role() = 'cliente' and client_id = app_client_id());
create policy trips_conductor_select on trips
  for select using (app_role() = 'conductor' and driver_id = auth.uid());

-- ---------------------------------------------------------------------
-- trip_events  (lectura; inserción vía service_role; inmutable por trigger)
-- ---------------------------------------------------------------------
create policy trip_events_ops_select on trip_events
  for select using (app_role() = 'operaciones');
create policy trip_events_cliente_select on trip_events
  for select using (app_role() = 'cliente' and app_is_trip_client(trip_id));
create policy trip_events_conductor_select on trip_events
  for select using (app_role() = 'conductor' and app_is_trip_driver(trip_id));

-- ---------------------------------------------------------------------
-- incidents
-- ---------------------------------------------------------------------
create policy incidents_ops_all on incidents
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy incidents_conductor_select on incidents
  for select using (app_role() = 'conductor' and app_is_trip_driver(trip_id));
create policy incidents_conductor_insert on incidents
  for insert with check (app_role() = 'conductor' and app_is_trip_driver(trip_id));

-- ---------------------------------------------------------------------
-- trip_exceptions  (solo operaciones)
-- ---------------------------------------------------------------------
create policy trip_exceptions_ops_all on trip_exceptions
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');

-- ---------------------------------------------------------------------
-- evidence  (conductor inserta en sus viajes; lectura ops/cliente/conductor;
-- inmutable por trigger)
-- ---------------------------------------------------------------------
create policy evidence_ops_select on evidence
  for select using (app_role() = 'operaciones');
create policy evidence_cliente_select on evidence
  for select using (app_role() = 'cliente' and app_is_trip_client(trip_id));
create policy evidence_conductor_select on evidence
  for select using (app_role() = 'conductor' and app_is_trip_driver(trip_id));
create policy evidence_conductor_insert on evidence
  for insert with check (
    app_role() = 'conductor'
    and app_is_trip_driver(trip_id)
    and created_by = auth.uid()
  );

-- ---------------------------------------------------------------------
-- evidence_links  (gestión por operaciones; resolución pública vía
-- Edge Function/función security definer, no por RLS)
-- ---------------------------------------------------------------------
create policy evidence_links_ops_all on evidence_links
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');

-- ---------------------------------------------------------------------
-- link_accesses  (inserción vía service_role; lectura operaciones)
-- ---------------------------------------------------------------------
create policy link_accesses_ops_select on link_accesses
  for select using (app_role() = 'operaciones');

-- ---------------------------------------------------------------------
-- notifications / notification_attempts  (escritura vía service_role)
-- ---------------------------------------------------------------------
create policy notifications_ops_select on notifications
  for select using (app_role() = 'operaciones');
create policy notification_attempts_ops_select on notification_attempts
  for select using (app_role() = 'operaciones');

-- ---------------------------------------------------------------------
-- warehouse
-- ---------------------------------------------------------------------
create policy warehouse_entries_ops_all on warehouse_entries
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy warehouse_entries_cliente_select on warehouse_entries
  for select using (app_role() = 'cliente' and owner_client_id = app_client_id());

create policy warehouse_entry_events_ops_select on warehouse_entry_events
  for select using (app_role() = 'operaciones');

create policy warehouse_dispatches_ops_all on warehouse_dispatches
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');

-- ---------------------------------------------------------------------
-- trip_positions  (operaciones todo; cliente solo sus viajes en tránsito)
-- ---------------------------------------------------------------------
create policy trip_positions_ops_all on trip_positions
  for all using (app_role() = 'operaciones')
  with check (app_role() = 'operaciones');
create policy trip_positions_cliente_select on trip_positions
  for select using (
    app_role() = 'cliente'
    and exists (
      select 1 from trips t
      where t.id = trip_id
        and t.client_id = app_client_id()
        and t.status = 'en_transito'
    )
  );
