-- =====================================================================
-- Creating a transport request (MVP-34)
-- =====================================================================
-- A request is a row and its contacts. This function creates them together, with the
-- permissions of the person who calls it (row level security stays the authority), and
-- keeps the data rules in one place. Nothing here changes or removes existing data.

-- A key the creator repeats on every attempt: a retry returns the request it already made.
alter table transport_requests add column creation_key uuid;

create unique index transport_requests_creation_key_idx
  on transport_requests (created_by, creation_key)
  where creation_key is not null;

-- create_transport_request(key, client, origin site, origin address, destination site,
--   destination address, pickup, cargo, contacts)
-- The client is for operations to say; a client always files for its own organization.
-- Contacts: [{"role": "...", "name": "...", "phone": "+56..."}], exactly one
-- responsable_origen, one responsable_destino and one to five aviso.
create function create_transport_request(
  p_creation_key        uuid,
  p_client_id           uuid,
  p_origin_site_id      uuid,
  p_origin_address      text,
  p_destination_site_id uuid,
  p_destination_address text,
  p_pickup_at           timestamptz,
  p_cargo               text,
  p_contacts            jsonb
)
returns uuid
language plpgsql security invoker set search_path = public, pg_temp
as $$
declare
  caller_role   user_role := app_role();
  target_client uuid;
  existing_id   uuid;
  new_id        uuid;
  cargo         text := regexp_replace(coalesce(p_cargo, ''), '^[[:space:]\u00a0]+|[[:space:]\u00a0]+$', '', 'g');
  origin_text   text := regexp_replace(coalesce(p_origin_address, ''), '^[[:space:]\u00a0]+|[[:space:]\u00a0]+$', '', 'g');
  dest_text     text := regexp_replace(coalesce(p_destination_address, ''), '^[[:space:]\u00a0]+|[[:space:]\u00a0]+$', '', 'g');
  person        jsonb;
  person_name   text;
  origins       int := 0;
  destinations  int := 0;
  notices       int := 0;
begin
  if caller_role is null or caller_role not in ('cliente', 'operaciones') then
    raise exception 'clients and operations only' using errcode = '42501';
  end if;

  if caller_role = 'cliente' then
    target_client := app_client_id();
    if p_client_id is not null and p_client_id is distinct from target_client then
      raise exception 'a client files for its own organization' using errcode = 'LT401';
    end if;
  else
    target_client := p_client_id;
    if target_client is null or not exists (select 1 from clients where id = target_client) then
      raise exception 'choose an existing client' using errcode = 'LT401';
    end if;
  end if;

  -- A retry returns what this person already made with the key, whatever it says now.
  if p_creation_key is not null then
    select id into existing_id from transport_requests
    where created_by = auth.uid() and creation_key = p_creation_key;
    if found then
      return existing_id;
    end if;
  end if;

  if cargo = '' or char_length(cargo) > 1000 then
    raise exception 'invalid cargo description' using errcode = 'LT402';
  end if;

  if p_pickup_at is null or p_pickup_at <= now() then
    raise exception 'the pickup must be in the future' using errcode = 'LT403';
  end if;

  -- Each end is a saved site of the client or an address, not both and not neither.
  if (p_origin_site_id is null) = (p_origin_address is null)
     or (p_origin_address is not null and (origin_text = '' or char_length(origin_text) > 200)) then
    raise exception 'invalid origin' using errcode = 'LT404';
  end if;
  if (p_destination_site_id is null) = (p_destination_address is null)
     or (p_destination_address is not null and (dest_text = '' or char_length(dest_text) > 200)) then
    raise exception 'invalid destination' using errcode = 'LT404';
  end if;
  if p_origin_site_id is not null
     and not exists (select 1 from sites where id = p_origin_site_id and client_id = target_client) then
    raise exception 'the origin site is not one of the client' using errcode = 'LT405';
  end if;
  if p_destination_site_id is not null
     and not exists (select 1 from sites where id = p_destination_site_id and client_id = target_client) then
    raise exception 'the destination site is not one of the client' using errcode = 'LT405';
  end if;

  if p_contacts is null or jsonb_typeof(p_contacts) <> 'array' then
    raise exception 'invalid contacts' using errcode = 'LT406';
  end if;
  for person in select value from jsonb_array_elements(p_contacts) loop
    if jsonb_typeof(person) <> 'object'
       or jsonb_typeof(person -> 'name') is distinct from 'string'
       or jsonb_typeof(person -> 'phone') is distinct from 'string' then
      raise exception 'invalid contact' using errcode = 'LT406';
    end if;
    person_name := regexp_replace(person ->> 'name', '^[[:space:]\u00a0]+|[[:space:]\u00a0]+$', '', 'g');
    if person_name = '' or char_length(person_name) > 120 then
      raise exception 'invalid contact name' using errcode = 'LT406';
    end if;
    if (person ->> 'phone') !~ '^\+[1-9][0-9]{7,14}$' then
      raise exception 'invalid contact phone' using errcode = 'LT406';
    end if;
    case person ->> 'role'
      when 'responsable_origen' then origins := origins + 1;
      when 'responsable_destino' then destinations := destinations + 1;
      when 'aviso' then notices := notices + 1;
      else raise exception 'invalid contact role' using errcode = 'LT406';
    end case;
  end loop;
  if origins <> 1 or destinations <> 1 or notices < 1 or notices > 5 then
    raise exception 'a request needs one person in charge at each end and one to five notices'
      using errcode = 'LT406';
  end if;

  insert into transport_requests (
    client_id, created_by, origin_site_id, origin_address, destination_site_id, destination_address,
    pickup_at, cargo_description, creation_key
  ) values (
    target_client, auth.uid(), p_origin_site_id, nullif(origin_text, ''),
    p_destination_site_id, nullif(dest_text, ''), p_pickup_at, cargo, p_creation_key
  )
  on conflict (created_by, creation_key) where creation_key is not null do nothing
  returning id into new_id;

  -- Two attempts at once: the other one won, and this one returns its request.
  if new_id is null then
    select id into new_id from transport_requests
    where created_by = auth.uid() and creation_key = p_creation_key;
    return new_id;
  end if;

  insert into request_contacts (request_id, role, name, phone)
  select new_id, (value ->> 'role')::contact_role,
         regexp_replace(value ->> 'name', '^[[:space:]\u00a0]+|[[:space:]\u00a0]+$', '', 'g'),
         value ->> 'phone'
  from jsonb_array_elements(p_contacts);

  return new_id;
end $$;

revoke execute on function create_transport_request(uuid, uuid, uuid, text, uuid, text, timestamptz, text, jsonb)
  from public, anon;
grant execute on function create_transport_request(uuid, uuid, uuid, text, uuid, text, timestamptz, text, jsonb)
  to authenticated;
