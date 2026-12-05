-- User onboarding (MVP-20). The functions below are for the onboard-user Edge Function,
-- except organization_key, which the unique index needs from whoever writes organizations.

-- Two organization names are the same when only case or spacing differ.
create or replace function organization_key(p_name text)
returns text
language sql immutable set search_path = public, pg_temp
as $$
  select lower(btrim(regexp_replace(p_name, '[[:space:]\u00a0]+', ' ', 'g')))
$$;

-- Organizations are picked by name, so two of them cannot share it.
create unique index clients_name_unique on clients (organization_key(name));

create or replace function organization_name_taken(p_name text)
returns boolean
language sql stable set search_path = public, pg_temp
as $$
  select exists (select 1 from clients where organization_key(name) = organization_key(p_name))
$$;

-- Inviting an email that was invited but never activated returns the same account, so
-- the server has to know beforehand whether it exists. Definer: only it reads auth.users.
create or replace function account_id(p_email text)
returns uuid
language sql stable security definer set search_path = public, pg_temp
as $$
  select id from auth.users where lower(email) = lower(btrim(p_email)) limit 1
$$;

-- Removes an account that never got a profile, and only for the request that created it
-- (its invitation tag): another request may still be saving that account's profile.
-- It shares the lock of onboard_user_records, so no profile appears between check and delete.
create or replace function discard_account(p_user_id uuid, p_request text)
returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  if exists (select 1 from profiles where id = p_user_id) then
    return 'in_use';
  end if;
  if exists (
    select 1 from auth.users
    where id = p_user_id
      and (p_request is null or raw_user_meta_data ->> 'onboarding_request' is distinct from p_request)
  ) then
    return 'not_owned';
  end if;
  delete from auth.users where id = p_user_id;
  return 'discarded';
end $$;

-- Creates the organization (when new), the profile and the driver record in one transaction.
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
    insert into clients (name, rut)
    values (btrim(p_client_name), nullif(btrim(p_client_rut), ''))
    returning id into organization;
  end if;

  insert into profiles (id, full_name, phone, role, client_id)
  values (p_user_id, btrim(p_full_name), nullif(btrim(p_phone), ''), p_role, organization);

  if p_role = 'conductor' then
    insert into drivers (id) values (p_user_id);
  end if;

  return organization;
end $$;

revoke execute on function organization_key(text) from public, anon;
revoke execute on function organization_name_taken(text) from public, anon, authenticated;
revoke execute on function account_id(text) from public, anon, authenticated;
revoke execute on function discard_account(uuid, text) from public, anon, authenticated;
revoke execute on function onboard_user_records(uuid, text, user_role, text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function organization_key(text) to authenticated, service_role;
grant execute on function organization_name_taken(text) to service_role;
grant execute on function account_id(text) to service_role;
grant execute on function discard_account(uuid, text) to service_role;
grant execute on function onboard_user_records(uuid, text, user_role, text, uuid, text, text)
  to service_role;
