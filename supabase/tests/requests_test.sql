-- Request and contact rules (MVP-25). Every check raises on failure and the whole script
-- runs in a transaction that is rolled back. Local database only.
\set ON_ERROR_STOP on
begin;

create function pg_temp.refused(statement text, expected text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    assert sqlstate = expected,
      format('FAIL: %s raised %s (%s), expected %s', statement, sqlstate, sqlerrm, expected);
    return;
  end;
  raise exception 'FAIL: accepted %', statement;
end $$;

insert into auth.users (id) values ('00000000-0000-0000-0000-000000002701');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000027c1', 'Requests Org', '70000011-7');
insert into profiles (id, full_name, phone, role) values
  ('00000000-0000-0000-0000-000000002701', 'Ops', null, 'operaciones');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description) values
  ('00000000-0000-0000-0000-0000000027b1', '00000000-0000-0000-0000-0000000027c1',
   '00000000-0000-0000-0000-000000002701', now(), 'Carga');

\echo 'a rejected request needs a reason'
select pg_temp.refused($$update transport_requests set status = 'rechazada'
  where id = '00000000-0000-0000-0000-0000000027b1'$$, '23514');
select pg_temp.refused($$update transport_requests set status = 'rechazada', reject_reason = '   '
  where id = '00000000-0000-0000-0000-0000000027b1'$$, '23514');
select pg_temp.refused($$insert into transport_requests (client_id, created_by, pickup_at, cargo_description, status)
  values ('00000000-0000-0000-0000-0000000027c1', '00000000-0000-0000-0000-000000002701', now(), 'x', 'rechazada')$$, '23514');
update transport_requests set status = 'rechazada', reject_reason = 'Sin capacidad'
  where id = '00000000-0000-0000-0000-0000000027b1';

\echo 'other states need no reason'
update transport_requests set status = 'aprobada', reject_reason = null
  where id = '00000000-0000-0000-0000-0000000027b1';
update transport_requests set status = 'cancelada'
  where id = '00000000-0000-0000-0000-0000000027b1';

\echo 'a contact needs a visible name and phone'
insert into request_contacts (request_id, role, name, phone)
  values ('00000000-0000-0000-0000-0000000027b1', 'aviso', 'Contacto', '+56911112222');
select pg_temp.refused($$insert into request_contacts (request_id, role, name, phone)
  values ('00000000-0000-0000-0000-0000000027b1', 'aviso', '', '+56911112222')$$, '23514');
select pg_temp.refused($$insert into request_contacts (request_id, role, name, phone)
  values ('00000000-0000-0000-0000-0000000027b1', 'aviso', '   ', '+56911112222')$$, '23514');
select pg_temp.refused($$insert into request_contacts (request_id, role, name, phone)
  values ('00000000-0000-0000-0000-0000000027b1', 'aviso', 'Contacto', '')$$, '23514');
select pg_temp.refused($$insert into request_contacts (request_id, role, name, phone)
  values ('00000000-0000-0000-0000-0000000027b1', 'aviso', 'Contacto', E'\t ')$$, '23514');
select pg_temp.refused($$update request_contacts set name = ' ' where name = 'Contacto'$$, '23514');
select pg_temp.refused($$update request_contacts set phone = '' where name = 'Contacto'$$, '23514');

\echo 'ALL REQUEST CHECKS PASSED'
rollback;
