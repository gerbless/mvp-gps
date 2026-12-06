-- Own profile edits and phone verification mark (MVP-22). Every check raises on failure
-- and the whole script runs in a transaction that is rolled back, so it leaves no data.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000301'),  -- operations
  ('00000000-0000-0000-0000-000000000302'),  -- client
  ('00000000-0000-0000-0000-000000000303'),  -- driver
  ('00000000-0000-0000-0000-000000000304'),  -- inactive client
  ('00000000-0000-0000-0000-000000000305');  -- account without profile

insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000003c1', 'Profile client', '70000009-5');

insert into profiles (id, full_name, phone, role, client_id, active) values
  ('00000000-0000-0000-0000-000000000301', 'Ops', null, 'operaciones', null, true),
  ('00000000-0000-0000-0000-000000000302', 'Client', null, 'cliente', '00000000-0000-0000-0000-0000000003c1', true),
  ('00000000-0000-0000-0000-000000000303', 'Driver', '+56911111111', 'conductor', null, true),
  ('00000000-0000-0000-0000-000000000304', 'Former', null, 'cliente', '00000000-0000-0000-0000-0000000003c1', false);

\echo 'who can call the function'
do $$
begin
  assert not has_function_privilege('anon', 'public.update_own_profile(text, text)', 'EXECUTE'),
    'FAIL: anonymous callers can execute update_own_profile';
  assert has_function_privilege('authenticated', 'public.update_own_profile(text, text)', 'EXECUTE'),
    'FAIL: signed-in people cannot execute update_own_profile';
  -- A call that leaves the phone out must not silently clear it.
  assert (select pronargdefaults from pg_proc where oid = 'public.update_own_profile(text, text)'::regprocedure) = 0,
    'FAIL: update_own_profile has defaults';
end $$;

-- The server marks the driver's phone as verified.
update profiles set phone_verified_at = now() where id = '00000000-0000-0000-0000-000000000303';

set local role authenticated;

\echo 'a driver edits only name and phone'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000303","role":"authenticated"}';
do $$
declare
  before profiles;
  after profiles;
begin
  select * into before from profiles where id = auth.uid();
  assert before.phone_verified_at is not null, 'FAIL: the server could not mark a phone';

  perform update_own_profile('  Dana Driver  ', ' +56 9 1111 1111 ');
  select * into after from profiles where id = auth.uid();
  assert after.full_name = 'Dana Driver', 'FAIL: name not trimmed or saved';
  assert after.phone = '+56911111111', 'FAIL: phone spacing not removed';
  assert after.phone_verified_at = before.phone_verified_at, 'FAIL: an unchanged phone lost its mark';
  assert (after.role, after.client_id, after.active, after.created_at)
    is not distinct from (before.role, before.client_id, before.active, before.created_at),
    'FAIL: another column changed';

  perform update_own_profile('Dana Driver', '+56922222222');
  select * into after from profiles where id = auth.uid();
  assert after.phone = '+56922222222', 'FAIL: new phone not saved';
  assert after.phone_verified_at is null, 'FAIL: a new phone kept the old mark';
end $$;

\echo 'spaces pasted from other applications are removed'
do $$
begin
  perform update_own_profile(U&'\00A0Dana Driver\00A0', U&'+56\00A09\00A02222\00A02222');
  assert (select (full_name, phone) = ('Dana Driver', '+56922222222') from profiles where id = auth.uid()),
    'FAIL: non-breaking spaces were kept';
end $$;

\echo 'rejected values change nothing'
do $$
declare
  bad record;
  code text;
begin
  for bad in
    select * from (values
      ('', '+56922222222', 'LT101'),
      (E' \t ', '+56922222222', 'LT101'),
      (repeat('a', 121), '+56922222222', 'LT101'),
      ('Dana', null, 'LT102'),
      ('Dana', '   ', 'LT102'),
      ('Dana', '912345678', 'LT103'),
      ('Dana', '+0123456789', 'LT103'),
      ('Dana', '+5691234', 'LT103'),
      ('Dana', '+5691234567890123', 'LT103'),
      ('Dana', '+56 9 abcd 5678', 'LT103')
    ) as t (full_name, phone, expected)
  loop
    begin
      perform update_own_profile(bad.full_name, bad.phone);
      raise exception 'FAIL: accepted name % phone %', bad.full_name, bad.phone;
    exception
      when others then
        get stacked diagnostics code = returned_sqlstate;
        assert code = bad.expected, format('FAIL: %s/%s gave %s: %s', bad.full_name, bad.phone, code, sqlerrm);
    end;
  end loop;
  assert (select (full_name, phone) = ('Dana Driver', '+56922222222') from profiles where id = auth.uid()),
    'FAIL: a rejected edit changed the profile';
end $$;

\echo 'a phone is optional outside driving'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000302","role":"authenticated"}';
do $$
begin
  perform update_own_profile('Clara Client', '+56933333333');
  perform update_own_profile('Clara Client', '');
  assert (select phone from profiles where id = auth.uid()) is null, 'FAIL: phone not cleared';
  update profiles set phone_verified_at = now() where id = auth.uid();
  assert (select phone_verified_at from profiles where id = auth.uid()) is null,
    'FAIL: a client marked itself verified';
end $$;

\echo 'operations cannot grant the mark, and its phone edits remove it'
reset role;
-- Policies refuse these writes today. A temporary one shows the trigger holds on its own.
create policy zz_test_ops_write on profiles for all to authenticated
  using (app_role() = 'operaciones') with check (app_role() = 'operaciones');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000301","role":"authenticated"}';
do $$
begin
  update profiles set phone_verified_at = now() + interval '1 day'
  where id = '00000000-0000-0000-0000-000000000301';
  assert (select phone_verified_at from profiles where id = auth.uid()) is null,
    'FAIL: operations marked a phone verified';

  insert into profiles (id, full_name, phone, role, phone_verified_at)
  values ('00000000-0000-0000-0000-000000000305', 'New', '+56955555555', 'conductor', now());
  assert (select phone_verified_at from profiles where id = '00000000-0000-0000-0000-000000000305') is null,
    'FAIL: operations created a verified phone';
  delete from profiles where id = '00000000-0000-0000-0000-000000000305';
end $$;
reset role;
drop policy zz_test_ops_write on profiles;
update profiles set phone_verified_at = now() where id = '00000000-0000-0000-0000-000000000303';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000301","role":"authenticated"}';
do $$
declare
  mark timestamptz;
begin
  select phone_verified_at into mark from profiles where id = '00000000-0000-0000-0000-000000000303';
  update profiles set phone_verified_at = null where id = '00000000-0000-0000-0000-000000000303';
  assert (select phone_verified_at from profiles where id = '00000000-0000-0000-0000-000000000303') = mark,
    'FAIL: operations changed the mark';

  perform admin_update_user('00000000-0000-0000-0000-000000000303', 'Driver', '+56944444444', null);
  assert (select phone_verified_at from profiles where id = '00000000-0000-0000-0000-000000000303') is null,
    'FAIL: a phone changed by operations stayed verified';
end $$;

\echo 'no active profile, no edit'
do $$
declare
  caller text;
begin
  foreach caller in array array[
    '00000000-0000-0000-0000-000000000304',
    '00000000-0000-0000-0000-000000000305'
  ] loop
    perform set_config('request.jwt.claims', json_build_object('sub', caller, 'role', 'authenticated')::text, true);
    begin
      perform update_own_profile('Intruder', '+56966666666');
      raise exception 'FAIL: % edited a profile', caller;
    exception
      when insufficient_privilege then null;
    end;
  end loop;
end $$;
reset role;
do $$
begin
  assert (select count(*) from profiles where full_name = 'Intruder') = 0, 'FAIL: a refused edit was saved';
end $$;

\echo 'a client cannot escalate by writing the table directly'
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000302","role":"authenticated"}';
do $$
begin
  update profiles set role = 'operaciones', client_id = null, active = true where id = auth.uid();
  begin
    insert into profiles (id, full_name, role) values (auth.uid(), 'x', 'operaciones')
    on conflict (id) do update set role = 'operaciones', client_id = null;
    raise exception 'FAIL: a client upserted its own profile';
  exception when insufficient_privilege then null;
  end;
  assert (select role = 'cliente' and client_id is not null from profiles where id = auth.uid()),
    'FAIL: a client changed its role or organization';
end $$;
reset role;

\echo 'the mark does not move to another account'
update profiles set phone = '+56977777777' where id = '00000000-0000-0000-0000-000000000301';
update profiles set phone_verified_at = now() where id = '00000000-0000-0000-0000-000000000301';
do $$
begin
  update profiles set id = '00000000-0000-0000-0000-000000000305'
  where id = '00000000-0000-0000-0000-000000000301';
  assert (select phone_verified_at from profiles where id = '00000000-0000-0000-0000-000000000305') is null,
    'FAIL: the mark followed the row to another account';
end $$;
reset role;

\echo 'ALL OWN PROFILE CHECKS PASSED'
rollback;
