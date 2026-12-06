-- 20261206070000_client_rut.sql
-- Clients and sites for the operations screens (MVP-30).
-- A client is identified by a valid Chilean RUT, whatever way it is created, and a site never moves
-- to another client because requests and trips refer to it.

-- =====================================================================
-- The RUT: a body of 7 or 8 digits, a hyphen and a check digit (modulus 11)
-- =====================================================================
-- Dots are accepted anywhere and spaces around the value, and a lowercase k. The canonical form has
-- no dots, a hyphen and an uppercase K. The result is null when the value is not a valid RUT.
create function canonical_rut(p_rut text)
returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp
as $$
declare
  cleaned  text;
  body     text;
  total    int := 0;
  factor   int := 2;
  digit    int;
  expected text;
begin
  if p_rut is null then
    return null;
  end if;

  cleaned := upper(btrim(replace(p_rut, '.', '')));
  if cleaned !~ '^[0-9]{7,8}-[0-9K]$' then
    return null;
  end if;

  body := split_part(cleaned, '-', 1);
  for i in reverse length(body)..1 loop
    total := total + substr(body, i, 1)::int * factor;
    factor := case when factor = 7 then 2 else factor + 1 end;
  end loop;

  digit := 11 - total % 11;
  expected := case digit when 11 then '0' when 10 then 'K' else digit::text end;
  if split_part(cleaned, '-', 2) <> expected then
    return null;
  end if;
  return cleaned;
end;
$$;

create function is_valid_rut(p_rut text)
returns boolean
language sql immutable set search_path = public, pg_temp
as $$
  select canonical_rut(p_rut) is not null
$$;

-- The check constraint and the trigger run these as the person writing the client.
revoke execute on function canonical_rut(text) from public, anon;
revoke execute on function is_valid_rut(text) from public, anon;
grant execute on function canonical_rut(text) to authenticated, service_role;
grant execute on function is_valid_rut(text) to authenticated, service_role;

-- =====================================================================
-- Precheck: a client without a valid RUT has nothing that can be completed here
-- =====================================================================
do $$
begin
  if exists (select 1 from clients where not is_valid_rut(rut)) then
    raise exception 'clients exist without a valid RUT: complete each one by hand, then run this migration again'
      using errcode = 'LT318';
  end if;
end $$;

-- A valid RUT written with dots or a lowercase k is kept in its canonical form.
update clients set rut = canonical_rut(rut) where rut <> canonical_rut(rut);

alter table clients
  alter column rut set not null,
  add constraint clients_rut_valid check (is_valid_rut(rut) and rut = canonical_rut(rut));

-- A write that does not go through the application stores the same form.
create function normalize_client_rut()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.rut := coalesce(canonical_rut(new.rut), new.rut);
  return new;
end;
$$;

create trigger clients_normalize_rut
  before insert or update of rut on clients
  for each row execute function normalize_client_rut();

-- =====================================================================
-- A site stays with its client
-- =====================================================================
create function guard_site_client()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.client_id is distinct from old.client_id then
    raise exception 'a site does not change client' using errcode = 'LT317';
  end if;
  return new;
end;
$$;

create trigger sites_client_guard
  before update of client_id on sites
  for each row execute function guard_site_client();

-- =====================================================================
-- An organization created by an invitation needs a valid RUT
-- =====================================================================
create or replace function onboard_user_records(
  p_user_id     uuid,
  p_full_name   text,
  p_role        user_role,
  p_phone       text default null,
  p_client_id   uuid default null,
  p_client_name text default null,
  p_client_rut  text default null
)
returns uuid
language plpgsql set search_path = public, pg_temp
as $$
declare
  organization uuid := p_client_id;
begin
  -- Two requests for one account take turns, so the second one sees the first profile.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  -- Its own code, so the caller never deletes an account that was already in use.
  if exists (select 1 from profiles where id = p_user_id) then
    raise exception 'account already has a profile' using errcode = 'LT001';
  end if;
  if coalesce(btrim(p_full_name), '') = '' then
    raise exception 'full name is required' using errcode = '22023';
  end if;
  if p_role <> 'cliente' and (p_client_id is not null or p_client_name is not null) then
    raise exception 'only client users belong to an organization' using errcode = '22023';
  end if;
  if p_client_id is not null and p_client_name is not null then
    raise exception 'choose one organization' using errcode = '22023';
  end if;
  if p_role = 'conductor' and coalesce(btrim(p_phone), '') = '' then
    raise exception 'drivers need a phone' using errcode = '22023';
  end if;

  if p_client_name is not null then
    if btrim(p_client_name) = '' then
      raise exception 'organization name is required' using errcode = '22023';
    end if;
    if not is_valid_rut(p_client_rut) then
      raise exception 'organization RUT is not valid' using errcode = '22023';
    end if;
    insert into clients (name, rut)
    values (btrim(p_client_name), canonical_rut(p_client_rut))
    returning id into organization;
  end if;

  insert into profiles (id, full_name, phone, role, client_id)
  values (p_user_id, btrim(p_full_name), nullif(btrim(p_phone), ''), p_role, organization);

  if p_role = 'conductor' then
    insert into drivers (id) values (p_user_id);
  end if;

  return organization;
end $$;

-- Trigger functions are not part of the API.
revoke execute on function normalize_client_rut() from public, anon, authenticated, service_role;
revoke execute on function guard_site_client() from public, anon, authenticated, service_role;
