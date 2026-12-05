-- User administration by Operations (MVP-70). Reading profiles stays under row level
-- security; every change to someone else's profile goes through the functions below.
drop policy profiles_ops_write on profiles;

-- An account is activated once the person chose a password. Opening the invitation link makes
-- Auth store a random one while the email is still unconfirmed; the chosen one comes later.
alter table profiles add column password_pending boolean not null default false;

create function track_chosen_password()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  -- Opening an invitation writes a made-up password before confirming the email. A first
  -- password written once it is confirmed is the person's own.
  if coalesce(old.encrypted_password, '') = '' and old.email_confirmed_at is null
    and old.invited_at is not null then
    update profiles set password_pending = true where id = new.id;
  elsif old.email_confirmed_at is not null then
    update profiles set password_pending = false where id = new.id and password_pending;
  end if;
  return null;
end $$;

create trigger accounts_chosen_password
  after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function track_chosen_password();

-- The one definition of an activated account: it has a password the person chose.
create function chose_password(p profiles, u auth.users)
returns boolean
language sql stable set search_path = public, pg_temp
as $$
  select coalesce(u.encrypted_password, '') <> '' and not p.password_pending
$$;

-- Whether Auth lets this account sign in with the password the person chose.
create function can_sign_in(p profiles, u auth.users)
returns boolean
language sql stable set search_path = public, pg_temp
as $$
  select chose_password(p, u) and u.email_confirmed_at is not null
     and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
$$;

-- A link to create a password is only for the caller who has not chosen one yet.
create function own_password_pending()
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from profiles p
    join auth.users u on u.id = p.id
    where p.id = auth.uid() and not chose_password(p, u)
  )
$$;

-- The profiles with what only auth.users knows.
create function list_users(p_user_id uuid default null)
returns table (
  id uuid, full_name text, email text, phone text, role user_role,
  client_id uuid, organization text, active boolean, password_chosen boolean
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
#variable_conflict use_column
begin
  if app_role() is distinct from 'operaciones' then
    raise exception 'operations only' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name, u.email::text, p.phone, p.role, p.client_id, c.name, p.active,
           chose_password(p, u)
    from profiles p
    join auth.users u on u.id = p.id
    left join clients c on c.id = p.client_id
    where p_user_id is null or p.id = p_user_id
    order by lower(p.full_name), p.id;
end $$;

-- Name, phone and, for a client, its organization. Email and role never change here.
create function admin_update_user(p_user_id uuid, p_full_name text, p_phone text, p_client_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  target_role user_role;
  new_name    text := regexp_replace(coalesce(p_full_name, ''), '^[[:space:]\u00a0]+|[[:space:]\u00a0]+$', '', 'g');
  new_phone   text := nullif(regexp_replace(coalesce(p_phone, ''), '[[:space:]\u00a0]', '', 'g'), '');
begin
  if app_role() is distinct from 'operaciones' then
    raise exception 'operations only' using errcode = '42501';
  end if;
  select role into target_role from profiles where id = p_user_id for update;
  if not found then
    raise exception 'unknown user' using errcode = 'LT202';
  end if;
  if new_name = '' or char_length(new_name) > 120 then
    raise exception 'invalid full name' using errcode = 'LT101';
  end if;
  if new_phone is null and target_role = 'conductor' then
    raise exception 'drivers need a phone' using errcode = 'LT102';
  end if;
  -- The same rule as update_own_profile and the onboard-user function.
  if new_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'invalid phone' using errcode = 'LT103';
  end if;
  if target_role = 'cliente' and not exists (select 1 from clients where id = p_client_id) then
    raise exception 'clients need an existing organization' using errcode = 'LT201';
  end if;

  update profiles
  set full_name = new_name,
      phone = new_phone,
      client_id = case when target_role = 'cliente' then p_client_id end
  where id = p_user_id;
end $$;

create function set_user_active(p_user_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if app_role() is distinct from 'operaciones' then
    raise exception 'operations only' using errcode = '42501';
  end if;
  if p_active is null then
    raise exception 'missing state' using errcode = '22004';
  end if;
  update profiles set active = p_active where id = p_user_id;
  if not found then
    raise exception 'unknown user' using errcode = 'LT202';
  end if;
end $$;

-- What the server needs to decide how to send access again.
create function account_access(p_user_id uuid)
returns table (email text, confirmed boolean, password_chosen boolean, active boolean)
language sql stable security definer set search_path = public, pg_temp
as $$
  select u.email::text, u.email_confirmed_at is not null, chose_password(p, u), p.active
  from profiles p
  join auth.users u on u.id = p.id
  where p.id = p_user_id
$$;

-- There must always be an active operations account that can sign in. Triggers, so it holds
-- for every path; the lock makes two simultaneous removals see each other.
create function require_another_operator(p_leaving uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('last_operator', 0));
  if not exists (
    select 1 from profiles p
    join auth.users u on u.id = p.id
    where p.id <> p_leaving and p.role = 'operaciones' and p.active and can_sign_in(p, u)
  ) then
    raise exception 'the last active operations account cannot be removed' using errcode = 'LT203';
  end if;
end $$;

create function guard_last_operator_profile()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if old.role = 'operaciones' and old.active
    and (tg_op = 'DELETE' or new.role <> 'operaciones' or not new.active or new.id <> old.id)
    -- When the account itself is being deleted it is already gone here: its own trigger decides.
    and exists (select 1 from auth.users u where u.id = old.id and can_sign_in(old, u))
  then
    perform require_another_operator(old.id);
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create function guard_last_operator_account()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  -- Deleting, soft deleting, banning or emptying an account all end its access.
  if exists (
    select 1 from profiles p
    where p.id = old.id and p.role = 'operaciones' and p.active
      and can_sign_in(p, old) and (tg_op = 'DELETE' or not can_sign_in(p, new))
  )
  then
    perform require_another_operator(old.id);
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger profiles_last_operator
  before update or delete on profiles
  for each row execute function guard_last_operator_profile();

create trigger accounts_last_operator
  before delete or update of encrypted_password, email_confirmed_at, deleted_at, banned_until
  on auth.users
  for each row execute function guard_last_operator_account();

revoke execute on function list_users(uuid) from public, anon;
revoke execute on function admin_update_user(uuid, text, text, uuid) from public, anon;
revoke execute on function set_user_active(uuid, boolean) from public, anon;
grant execute on function list_users(uuid) to authenticated;
grant execute on function admin_update_user(uuid, text, text, uuid) to authenticated;
grant execute on function set_user_active(uuid, boolean) to authenticated;

revoke execute on function account_access(uuid) from public, anon, authenticated;
grant execute on function account_access(uuid) to service_role;
revoke execute on function require_another_operator(uuid) from public, anon, authenticated;
revoke execute on function track_chosen_password() from public, anon, authenticated;
revoke execute on function chose_password(profiles, auth.users) from public, anon, authenticated;
revoke execute on function can_sign_in(profiles, auth.users) from public, anon, authenticated;
revoke execute on function own_password_pending() from public, anon;
grant execute on function own_password_pending() to authenticated;
