-- User administration (MVP-70). Every check raises on failure and the whole script runs
-- in a transaction that is rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

-- Operators that already exist locally must not count: only activated ones do.
update profiles set password_pending = true where role = 'operaciones';

insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000701', 'boss@admin.test', 'hash', now()),
  ('00000000-0000-0000-0000-000000000702', 'second@admin.test', 'hash', now()),
  ('00000000-0000-0000-0000-000000000703', 'invited-ops@admin.test', '', null),
  ('00000000-0000-0000-0000-000000000704', 'client@admin.test', 'hash', now()),
  ('00000000-0000-0000-0000-000000000705', 'driver@admin.test', '', now()),
  ('00000000-0000-0000-0000-000000000706', 'former@admin.test', 'hash', now()),
  ('00000000-0000-0000-0000-000000000707', 'orphan@admin.test', null, null);
insert into clients (id, name, rut) values
  ('00000000-0000-0000-0000-0000000007c1', 'Admin Org One', '70000024-9'),
  ('00000000-0000-0000-0000-0000000007c2', 'Admin Org Two', '70000025-7');
insert into profiles (id, full_name, phone, role, client_id, active) values
  ('00000000-0000-0000-0000-000000000701', 'Boss', null, 'operaciones', null, true),
  ('00000000-0000-0000-0000-000000000702', 'Second', null, 'operaciones', null, true),
  ('00000000-0000-0000-0000-000000000703', 'Invited Ops', null, 'operaciones', null, true),
  ('00000000-0000-0000-0000-000000000704', 'Client', null, 'cliente', '00000000-0000-0000-0000-0000000007c1', true),
  ('00000000-0000-0000-0000-000000000705', 'Driver', '+56911111111', 'conductor', null, true),
  ('00000000-0000-0000-0000-000000000706', 'Former', null, 'operaciones', null, false);
insert into drivers (id) values ('00000000-0000-0000-0000-000000000705');

\echo 'who can call the functions'
do $$
declare
  signature text;
begin
  foreach signature in array array[
    'public.list_users(uuid)',
    'public.admin_update_user(uuid, text, text, uuid)',
    'public.set_user_active(uuid, boolean)'
  ] loop
    assert not has_function_privilege('anon', signature, 'EXECUTE'), 'anon executes ' || signature;
    assert has_function_privilege('authenticated', signature, 'EXECUTE'), 'signed in cannot execute ' || signature;
  end loop;
  assert not has_function_privilege('authenticated', 'public.account_access(uuid)', 'EXECUTE'), 'API reads accounts';
  assert has_function_privilege('service_role', 'public.account_access(uuid)', 'EXECUTE'), 'server cannot read accounts';
end $$;

set local role authenticated;

\echo 'only active operations administers'
do $$
declare
  caller text;
  call text;
begin
  foreach caller in array array[
    '00000000-0000-0000-0000-000000000704',  -- client
    '00000000-0000-0000-0000-000000000705',  -- driver
    '00000000-0000-0000-0000-000000000706',  -- deactivated operations
    '00000000-0000-0000-0000-000000000707'   -- no profile
  ] loop
    perform set_config('request.jwt.claims', json_build_object('sub', caller, 'role', 'authenticated')::text, true);
    foreach call in array array[
      'select count(*) from list_users()',
      'select admin_update_user(''00000000-0000-0000-0000-000000000702'', ''x'', null, null)',
      'select set_user_active(''00000000-0000-0000-0000-000000000702'', false)'
    ] loop
      begin
        execute call;
        raise exception 'FAIL: % ran %', caller, call;
      exception
        when insufficient_privilege then null;
      end;
    end loop;
  end loop;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000701","role":"authenticated"}';

\echo 'the list shows every profile with email, organization and activation'
do $$
declare
  item record;
begin
  for item in select * from (values
    ('boss@admin.test', 'operaciones', null, true, true),
    ('invited-ops@admin.test', 'operaciones', null, true, false),
    ('client@admin.test', 'cliente', 'Admin Org One', true, true),
    ('driver@admin.test', 'conductor', null, true, false),
    ('former@admin.test', 'operaciones', null, false, true)
  ) as expected(email, role, organization, active, activated) loop
    assert exists (
      select 1 from list_users() u
      where u.email = item.email and u.role::text = item.role and u.active = item.active
        and u.password_chosen = item.activated and u.organization is not distinct from item.organization
    ), 'FAIL: list row for ' || item.email;
  end loop;
  assert not exists (select 1 from list_users() where email = 'orphan@admin.test'), 'FAIL: account without profile listed';
  assert (select array_agg(email) from list_users('00000000-0000-0000-0000-000000000704')) = array['client@admin.test'],
    'FAIL: one user by id';
  assert not exists (select 1 from list_users('00000000-0000-0000-0000-000000000707')), 'FAIL: unknown id';
end $$;

\echo 'operations reads but no longer writes profiles directly'
do $$
declare
  changed int;
begin
  assert (select count(*) from profiles) >= 6, 'FAIL: operations cannot read profiles';
  update profiles set full_name = 'Direct' where id = '00000000-0000-0000-0000-000000000702';
  get diagnostics changed = row_count;
  assert changed = 0, 'FAIL: direct update';
  delete from profiles where id = '00000000-0000-0000-0000-000000000702';
  get diagnostics changed = row_count;
  assert changed = 0, 'FAIL: direct delete';
  begin
    insert into profiles (id, full_name, role) values ('00000000-0000-0000-0000-000000000707', 'Direct', 'operaciones');
    raise exception 'FAIL: direct insert';
  exception
    when insufficient_privilege then null;
  end;
end $$;

\echo 'basic data follows the rules of each role'
do $$
declare
  bad record;
begin
  perform admin_update_user('00000000-0000-0000-0000-000000000704', '  New Name ', '+56 9 2222 2222', '00000000-0000-0000-0000-0000000007c2');
  assert exists (
    select 1 from profiles where id = '00000000-0000-0000-0000-000000000704'
      and full_name = 'New Name' and phone = '+56922222222' and role = 'cliente'
      and client_id = '00000000-0000-0000-0000-0000000007c2'
  ), 'FAIL: client edit';
  perform admin_update_user('00000000-0000-0000-0000-000000000704', U&'\00A0New Name\00A0', U&'+56\00A09\00A02222\00A02222', '00000000-0000-0000-0000-0000000007c2');
  assert (select (full_name, phone) = ('New Name', '+56922222222') from profiles where id = '00000000-0000-0000-0000-000000000704'),
    'FAIL: non-breaking spaces were kept';
  -- An organization sent for another role is ignored.
  perform admin_update_user('00000000-0000-0000-0000-000000000702', 'Second', '', '00000000-0000-0000-0000-0000000007c1');
  assert (select client_id is null and phone is null from profiles where id = '00000000-0000-0000-0000-000000000702'), 'FAIL: operations edit';

  for bad in select * from (values
    ('00000000-0000-0000-0000-000000000704'::uuid, '   ', null, '00000000-0000-0000-0000-0000000007c1'::uuid, 'LT101'),
    ('00000000-0000-0000-0000-000000000704', repeat('a', 121), null, '00000000-0000-0000-0000-0000000007c1', 'LT101'),
    ('00000000-0000-0000-0000-000000000705', 'Driver', '', null, 'LT102'),
    ('00000000-0000-0000-0000-000000000705', 'Driver', '912345678', null, 'LT103'),
    ('00000000-0000-0000-0000-000000000704', 'Client', null, null, 'LT201'),
    ('00000000-0000-0000-0000-000000000704', 'Client', null, '00000000-0000-0000-0000-0000000007c9', 'LT201'),
    ('00000000-0000-0000-0000-000000000707', 'Nobody', null, null, 'LT202')
  ) as cases(id, name, phone, organization, code) loop
    begin
      perform admin_update_user(bad.id, bad.name, bad.phone, bad.organization);
      raise exception 'FAIL: accepted, expected %', bad.code;
    exception
      when others then
        assert sqlstate = bad.code, 'FAIL: expected ' || bad.code || ', got ' || sqlstate || ' ' || sqlerrm;
    end;
  end loop;
  assert (select full_name = 'Driver' and phone = '+56911111111' from profiles where id = '00000000-0000-0000-0000-000000000705'), 'FAIL: rejected edit changed data';
end $$;

\echo 'deactivation removes permissions and reactivation returns them'
do $$
begin
  perform set_user_active('00000000-0000-0000-0000-000000000704', false);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000704","role":"authenticated"}', true);
  assert app_role() is null, 'FAIL: deactivated account keeps a role';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000701","role":"authenticated"}', true);
  perform set_user_active('00000000-0000-0000-0000-000000000704', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000704","role":"authenticated"}', true);
  assert app_role() = 'cliente', 'FAIL: reactivated account has no role';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000701","role":"authenticated"}', true);
  begin
    perform set_user_active('00000000-0000-0000-0000-000000000707', false);
    raise exception 'FAIL: account without profile';
  exception
    when others then assert sqlstate = 'LT202', 'FAIL: ' || sqlerrm;
  end;
  begin
    perform set_user_active('00000000-0000-0000-0000-000000000702', null);
    raise exception 'FAIL: null state accepted';
  exception
    when others then assert sqlstate = '22004', 'FAIL: ' || sqlerrm;
  end;
end $$;

\echo 'an activated operations account always remains'
do $$
begin
  perform set_user_active('00000000-0000-0000-0000-000000000702', false);
  -- Only the invited one is left besides the boss: it cannot sign in, so it does not count.
  begin
    perform set_user_active('00000000-0000-0000-0000-000000000701', false);
    raise exception 'FAIL: the last operator deactivated itself';
  exception
    when others then assert sqlstate = 'LT203', 'FAIL: ' || sqlerrm;
  end;
  assert app_role() = 'operaciones', 'FAIL: last operator lost its role';
  -- Operators that never activated can be deactivated.
  perform set_user_active('00000000-0000-0000-0000-000000000703', false);
end $$;

reset role;

\echo 'no other path removes the last operator either'
do $$
declare
  attempt text;
begin
  foreach attempt in array array[
    'update profiles set active = false where id = ''00000000-0000-0000-0000-000000000701''',
    'update profiles set role = ''conductor'' where id = ''00000000-0000-0000-0000-000000000701''',
    'delete from profiles where id = ''00000000-0000-0000-0000-000000000701''',
    'delete from auth.users where id = ''00000000-0000-0000-0000-000000000701''',
    -- Auth soft deletes with an update, and can also ban or empty an account.
    'update auth.users set encrypted_password = null, deleted_at = now() where id = ''00000000-0000-0000-0000-000000000701''',
    'update auth.users set deleted_at = now() where id = ''00000000-0000-0000-0000-000000000701''',
    'update auth.users set banned_until = now() + interval ''1 day'' where id = ''00000000-0000-0000-0000-000000000701''',
    'update auth.users set email_confirmed_at = null where id = ''00000000-0000-0000-0000-000000000701''',
    'update auth.users set encrypted_password = '''' where id = ''00000000-0000-0000-0000-000000000701'''
  ] loop
    begin
      execute attempt;
      raise exception 'FAIL: %', attempt;
    exception
      when others then assert sqlstate = 'LT203', 'FAIL: ' || attempt || ' ' || sqlerrm;
    end;
  end loop;
  -- Changing the password keeps the account able to sign in.
  update auth.users set encrypted_password = 'other', banned_until = now() - interval '1 day'
  where id = '00000000-0000-0000-0000-000000000701';
  -- An operator who cannot sign in is not the one that remains.
  update profiles set active = true where id = '00000000-0000-0000-0000-000000000702';
  foreach attempt in array array[
    'banned_until = now() + interval ''1 day''',
    'deleted_at = now()',
    'email_confirmed_at = null'
  ] loop
    begin
      execute 'update auth.users set ' || attempt || ' where id = ''00000000-0000-0000-0000-000000000702''';
      update profiles set active = false where id = '00000000-0000-0000-0000-000000000701';
      raise exception 'FAIL: only an operator with % remained', attempt;
    exception
      when others then assert sqlstate = 'LT203', 'FAIL: ' || attempt || ' ' || sqlerrm;
    end;
  end loop;
  update profiles set active = false where id = '00000000-0000-0000-0000-000000000702';
  -- Its other data stays editable.
  update profiles set full_name = 'Boss Renamed' where id = '00000000-0000-0000-0000-000000000701';
  -- With a second activated operator, the first can go.
  update profiles set active = true where id = '00000000-0000-0000-0000-000000000702';
  delete from auth.users where id = '00000000-0000-0000-0000-000000000701';
  assert not exists (select 1 from profiles where id = '00000000-0000-0000-0000-000000000701'), 'FAIL: account kept';
end $$;

\echo 'the password Auth stores when a link is opened does not activate the account'
insert into auth.users (id, email, encrypted_password, invited_at) values
  ('00000000-0000-0000-0000-000000000708', 'opened@admin.test', '', now());
insert into profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-000000000708', 'Opened', 'operaciones');
-- The writes Auth makes, in order: random password, confirmation, then the person's own.
update auth.users set encrypted_password = 'random' where id = '00000000-0000-0000-0000-000000000708';
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-000000000708';
do $$
begin
  assert not (select password_chosen from account_access('00000000-0000-0000-0000-000000000708')), 'FAIL: opened link counts as activated';
  -- It cannot sign in, so it is not the operator that remains.
  begin
    update profiles set active = false where id = '00000000-0000-0000-0000-000000000702';
    raise exception 'FAIL: only an unfinished operator remained';
  exception
    when others then assert sqlstate = 'LT203', 'FAIL: ' || sqlerrm;
  end;
  update auth.users set encrypted_password = 'chosen' where id = '00000000-0000-0000-0000-000000000708';
  assert (select password_chosen from account_access('00000000-0000-0000-0000-000000000708')), 'FAIL: chosen password not counted';
  update profiles set active = false where id = '00000000-0000-0000-0000-000000000702';
  update profiles set active = true where id = '00000000-0000-0000-0000-000000000702';
end $$;

\echo 'the first password chosen after recovering an unopened invitation counts'
insert into auth.users (id, email, encrypted_password, invited_at) values
  ('00000000-0000-0000-0000-000000000709', 'reordered@admin.test', '', now());
insert into profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-000000000709', 'Reordered', 'conductor');
-- Opening a password link before the invitation confirms the email and writes no password.
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-000000000709';

\echo 'each person learns only whether their own password is still to be chosen'
do $$
begin
  assert not has_function_privilege('anon', 'public.own_password_pending()', 'EXECUTE'), 'anon asks';
  assert not has_function_privilege('authenticated', 'public.chose_password(public.profiles, auth.users)', 'EXECUTE'), 'API helper';
  assert not has_function_privilege('authenticated', 'public.can_sign_in(public.profiles, auth.users)', 'EXECUTE'), 'API helper';
end $$;
set local role authenticated;
do $$
declare
  item record;
begin
  for item in select * from (values
    ('00000000-0000-0000-0000-000000000709', true),   -- confirmed, nothing chosen
    ('00000000-0000-0000-0000-000000000703', true),   -- never opened
    ('00000000-0000-0000-0000-000000000702', false),  -- activated
    ('00000000-0000-0000-0000-000000000707', false)   -- no profile
  ) as expected(caller, pending) loop
    perform set_config('request.jwt.claims', json_build_object('sub', item.caller, 'role', 'authenticated')::text, true);
    assert own_password_pending() = item.pending, 'FAIL: pending password of ' || item.caller;
  end loop;
end $$;
reset role;
update auth.users set encrypted_password = 'chosen' where id = '00000000-0000-0000-0000-000000000709';
do $$
begin
  assert (select password_chosen from account_access('00000000-0000-0000-0000-000000000709')),
    'FAIL: the first password chosen after recovering is not counted';
end $$;

set local role service_role;

\echo 'the server reads what it needs to resend access'
do $$
declare
  item record;
begin
  for item in select * from (values
    ('00000000-0000-0000-0000-000000000703'::uuid, 'invited-ops@admin.test', false, false, false),
    ('00000000-0000-0000-0000-000000000705', 'driver@admin.test', true, false, true),
    ('00000000-0000-0000-0000-000000000702', 'second@admin.test', true, true, true)
  ) as expected(id, email, confirmed, activated, active) loop
    assert exists (
      select 1 from account_access(item.id) a
      where a.email = item.email and a.confirmed = item.confirmed
        and a.password_chosen = item.activated and a.active = item.active
    ), 'FAIL: access of ' || item.email;
  end loop;
  assert not exists (select 1 from account_access('00000000-0000-0000-0000-000000000707')), 'FAIL: account without profile';
end $$;

rollback;
\echo 'ALL USER ADMINISTRATION CHECKS PASSED'
