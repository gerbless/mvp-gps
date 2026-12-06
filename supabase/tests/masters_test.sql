-- Identity and master data integrity (MVP-24). Every check raises on failure and the whole
-- script runs in a transaction that is rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

-- Fails unless the statement is rejected with the expected SQLSTATE.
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

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000002401'),
  ('00000000-0000-0000-0000-000000002402');
insert into profiles (id, full_name, phone, role) values
  ('00000000-0000-0000-0000-000000002401', 'Ops', null, 'operaciones'),
  ('00000000-0000-0000-0000-000000002402', 'Driver', '+56911112222', 'conductor');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000024c1', 'Masters Org', '70000006-0');

\echo 'every master table has a uuid key and a creation date'
do $$
declare
  name text;
begin
  foreach name in array array['profiles', 'clients', 'sites', 'drivers', 'vehicles'] loop
    assert exists (select 1 from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = name
        and c.column_name = 'id' and c.data_type = 'uuid'), 'FAIL: uuid key on ' || name;
    assert exists (select 1 from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = name and c.column_name = 'created_at'
        and c.data_type = 'timestamp with time zone' and c.is_nullable = 'NO'
        and c.column_default is not null), 'FAIL: created_at on ' || name;
  end loop;
end $$;

\echo 'only a driver profile has a driver record'
select pg_temp.refused($$insert into drivers (id) values ('00000000-0000-0000-0000-000000002401')$$, 'LT301');
insert into drivers (id) values ('00000000-0000-0000-0000-000000002402');
select pg_temp.refused($$update profiles set role = 'operaciones' where id = '00000000-0000-0000-0000-000000002402'$$, 'LT302');
select pg_temp.refused($$update drivers set id = '00000000-0000-0000-0000-000000002401'$$, 'LT301');
update profiles set full_name = 'Driver renamed' where id = '00000000-0000-0000-0000-000000002402';

\echo 'names cannot be blank'
select pg_temp.refused($$insert into clients (name, rut) values ('   ', '70000030-3')$$, '23514');
select pg_temp.refused($$insert into clients (name, rut) values (E'\t\n', '70000031-1')$$, '23514');
select pg_temp.refused($$insert into sites (client_id, name) values ('00000000-0000-0000-0000-0000000024c1', ' ')$$, '23514');

\echo 'a plate identifies one vehicle however it is written'
insert into vehicles (plate) values ('AB123');
select pg_temp.refused($$insert into vehicles (plate) values ('ab-123')$$, '23505');
select pg_temp.refused($$insert into vehicles (plate) values (' Ab 1.23 ')$$, '23505');
select pg_temp.refused($$insert into vehicles (plate) values (' - ')$$, '23514');
insert into vehicles (plate) values ('AB124');

\echo 'coordinates come together and inside range'
insert into sites (client_id, name) values ('00000000-0000-0000-0000-0000000024c1', 'No point');
insert into sites (client_id, name, lat, lng) values ('00000000-0000-0000-0000-0000000024c1', 'Edge', -90, 180);
select pg_temp.refused($$insert into sites (client_id, name, lat) values ('00000000-0000-0000-0000-0000000024c1', 'x', 1)$$, '23514');
select pg_temp.refused($$insert into sites (client_id, name, lng) values ('00000000-0000-0000-0000-0000000024c1', 'x', 1)$$, '23514');
select pg_temp.refused($$insert into sites (client_id, name, lat, lng) values ('00000000-0000-0000-0000-0000000024c1', 'x', 90.1, 0)$$, '23514');
select pg_temp.refused($$insert into sites (client_id, name, lat, lng) values ('00000000-0000-0000-0000-0000000024c1', 'x', 0, -180.1)$$, '23514');

\echo 'a client with sites cannot be deleted'
select pg_temp.refused($$delete from clients where id = '00000000-0000-0000-0000-0000000024c1'$$, '23503');
do $$
begin
  assert (select count(*) from sites where client_id = '00000000-0000-0000-0000-0000000024c1') = 2,
    'FAIL: sites were not kept';
end $$;

\echo 'ALL MASTER DATA CHECKS PASSED'
rollback;
