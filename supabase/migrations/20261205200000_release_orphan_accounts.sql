-- Accounts without a profile (MVP-69). An invitation sent outside the application, or an
-- interrupted onboarding, leaves an account that would block onboarding that email.

-- Removes such an account so it can be invited again with a role. It only removes one that
-- never got a profile, was never activated, is not banned (removing it would lift the ban)
-- and is older than 5 minutes, so an onboarding still in progress keeps its account.
-- Answers 'released' (also when it is already gone), 'in_use', 'activated', 'blocked' or
-- 'recent'. Definer: only it reads and deletes auth.users.
create or replace function release_orphan_account(p_user_id uuid)
returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  account record;
begin
  -- The lock of onboard_user_records: no profile appears between check and delete.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  if exists (select 1 from profiles where id = p_user_id) then
    return 'in_use';
  end if;
  -- Locked, so the account cannot be activated between check and delete.
  select created_at, email_confirmed_at, phone_confirmed_at, last_sign_in_at, banned_until
    into account
    from auth.users
    where id = p_user_id
    for update;
  if not found then
    return 'released';
  end if;
  if coalesce(account.email_confirmed_at, account.phone_confirmed_at, account.last_sign_in_at)
    is not null then
    return 'activated';
  end if;
  if account.banned_until > now() then
    return 'blocked';
  end if;
  if account.created_at is null or account.created_at > now() - interval '5 minutes' then
    return 'recent';
  end if;
  delete from auth.users where id = p_user_id;
  return 'released';
end $$;

revoke execute on function release_orphan_account(uuid) from public, anon, authenticated;
grant execute on function release_orphan_account(uuid) to service_role;
