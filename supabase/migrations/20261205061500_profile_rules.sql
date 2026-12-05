-- Profile and role rules (MVP-19).

-- A 'cliente' user belongs to an organization; no other role does.
alter table profiles
  add constraint profiles_client_matches_role
  check ((role = 'cliente') = (client_id is not null));

-- A disabled profile grants nothing: every business policy goes through these helpers.
-- pg_temp goes last so a temporary table cannot shadow profiles.
create or replace function app_role()
returns user_role
language sql stable security definer set search_path = public, pg_temp
as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function app_client_id()
returns uuid
language sql stable security definer set search_path = public, pg_temp
as $$
  select client_id from profiles where id = auth.uid() and active
$$;
