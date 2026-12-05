-- Own profile edits and the groundwork for phone verification (MVP-22).

-- Set only by the server once a phone is confirmed (WhatsApp verification, MVP-71).
alter table profiles add column phone_verified_at timestamptz;

-- A new phone or account is never verified, whoever changes it. API roles cannot set or move the mark.
-- Not security definer on purpose: current_user has to be the caller.
create function guard_phone_verification()
returns trigger
language plpgsql set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and (new.phone is distinct from old.phone or new.id <> old.id) then
    new.phone_verified_at := null;
  elsif current_user in ('anon', 'authenticated') then
    new.phone_verified_at := case when tg_op = 'UPDATE' then old.phone_verified_at end;
  end if;
  return new;
end $$;

create trigger profiles_phone_verification
  before insert or update on profiles
  for each row execute function guard_phone_verification();

-- The only way a person edits their own profile: name and phone, nothing else.
-- A row policy would let them write every column, their role included.
create function update_own_profile(p_full_name text, p_phone text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  caller_role user_role := app_role();  -- null without an active profile
  new_name    text := regexp_replace(coalesce(p_full_name, ''), '^[[:space:] ]+|[[:space:] ]+$', '', 'g');
  new_phone   text := nullif(regexp_replace(coalesce(p_phone, ''), '[[:space:] ]', '', 'g'), '');
begin
  if caller_role is null then
    raise exception 'no active profile' using errcode = '42501';
  end if;
  if new_name = '' or char_length(new_name) > 120 then
    raise exception 'invalid full name' using errcode = 'LT101';
  end if;
  if new_phone is null and caller_role = 'conductor' then
    raise exception 'drivers need a phone' using errcode = 'LT102';
  end if;
  -- E.164, the format WhatsApp needs; the same rule as the onboard-user function.
  if new_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'invalid phone' using errcode = 'LT103';
  end if;

  update profiles set full_name = new_name, phone = new_phone where id = auth.uid() and active;
end $$;

revoke execute on function update_own_profile(text, text) from public, anon;
grant execute on function update_own_profile(text, text) to authenticated;
