-- Tighter permissions for the API roles and security definer functions (MVP-19).

-- Only operations, which owns trip exceptions, learns whether one exists. The trip
-- state machine runs this as operations or as the server. The server is named by the
-- database role in use (service role, or direct SQL), never by missing token claims;
-- inside a security definer function the 'role' setting still holds that role.
create or replace function trip_has_exception(p_trip_id uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select (current_setting('role') in ('service_role', 'postgres', 'none')
      or coalesce(app_role() = 'operaciones', false))
    and exists (select 1 from trip_exceptions where trip_id = p_trip_id)
$$;

revoke execute on function trip_has_exception(uuid) from public, anon;
grant execute on function trip_has_exception(uuid) to authenticated, service_role;

-- A disabled driver, or a profile that is no longer a driver, drives no trip.
create or replace function app_is_trip_driver(p_trip_id uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce(app_role() = 'conductor', false) and exists (
    select 1 from trips t
    where t.id = p_trip_id and t.driver_id = auth.uid()
  )
$$;

alter function app_is_trip_client(uuid) set search_path = public, pg_temp;

-- Row level security does not cover TRUNCATE, so the API roles must not hold it.
-- The default privileges only reach tables created by postgres, the owner of every
-- table here; postgres may not change the platform owner's (supabase_admin) defaults.
-- supabase/tests/api_permissions_test.sql fails if another role owns a public table.
revoke truncate on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate on tables from anon, authenticated;
