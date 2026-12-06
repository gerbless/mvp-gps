-- User onboarding functions (MVP-20). Every check raises on failure and the whole
-- script runs in a transaction that is rolled back, so it leaves no data.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000201', 'ops@onboarding.test'),
  ('00000000-0000-0000-0000-000000000202', 'client@onboarding.test'),
  ('00000000-0000-0000-0000-000000000203', 'second@onboarding.test'),
  ('00000000-0000-0000-0000-000000000204', 'driver@onboarding.test'),
  ('00000000-0000-0000-0000-000000000205', 'rejected@onboarding.test');
update auth.users set raw_user_meta_data = '{"onboarding_request": "mine"}'
where id in ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000205');

\echo 'only the server can call the onboarding functions'
do $$
declare
  signature text;
begin
  foreach signature in array array[
    'public.account_id(text)',
    'public.discard_account(uuid, text)',
    'public.release_orphan_account(uuid)',
    'public.organization_name_taken(text)',
    'public.onboard_user_records(uuid, text, user_role, text, uuid, text, text)'
  ] loop
    if has_function_privilege('anon', signature, 'EXECUTE')
      or has_function_privilege('authenticated', signature, 'EXECUTE') then
      raise exception 'API roles can execute %', signature;
    end if;
    if not has_function_privilege('service_role', signature, 'EXECUTE') then
      raise exception 'service_role cannot execute %', signature;
    end if;
  end loop;
end $$;

set local role service_role;

\echo 'account lookup ignores case and surrounding spaces'
do $$
begin
  if account_id('  OPS@onboarding.test ')
    is distinct from '00000000-0000-0000-0000-000000000201' then
    raise exception 'existing account not found';
  end if;
  if account_id('nobody@onboarding.test') is not null then
    raise exception 'unknown email reported as existing';
  end if;
end $$;

\echo 'each role gets its records'
do $$
declare
  organization uuid;
begin
  perform onboard_user_records('00000000-0000-0000-0000-000000000201', ' Ops Person ', 'operaciones');
  organization := onboard_user_records(
    '00000000-0000-0000-0000-000000000202', 'Client Person', 'cliente',
    p_client_name => ' Acme Build ', p_client_rut => '76.000.000-0');
  perform onboard_user_records(
    '00000000-0000-0000-0000-000000000203', 'Second Client', 'cliente', p_client_id => organization);
  perform onboard_user_records(
    '00000000-0000-0000-0000-000000000204', 'Driver Person', 'conductor', p_phone => '+56912345678');

  if not exists (select 1 from profiles where id = '00000000-0000-0000-0000-000000000201'
                 and full_name = 'Ops Person' and role = 'operaciones' and active) then
    raise exception 'operations profile missing';
  end if;
  if not exists (select 1 from clients where id = organization
                 and name = 'Acme Build' and rut = '76000000-0') then
    raise exception 'organization missing';
  end if;
  if (select count(*) from profiles where client_id = organization) <> 2 then
    raise exception 'client profiles not linked to the organization';
  end if;
  if not exists (select 1 from drivers d join profiles p using (id)
                 where d.id = '00000000-0000-0000-0000-000000000204' and p.phone = '+56912345678') then
    raise exception 'driver records missing';
  end if;
end $$;

\echo 'rejected onboardings leave nothing behind'
do $$
declare
  attempt record;
  state text;
  organizations bigint := (select count(*) from clients);
  profile_count bigint := (select count(*) from profiles);
begin
  for attempt in
    select * from (values
      ('duplicate organization name', '23505',
       $q$select onboard_user_records('00000000-0000-0000-0000-000000000205', 'X', 'cliente', p_client_name => 'ACME BUILD', p_client_rut => '76.000.000-0')$q$),
      ('client without organization', '23514',
       $q$select onboard_user_records('00000000-0000-0000-0000-000000000205', 'X', 'cliente')$q$),
      ('client with two organizations', '22023',
       $q$select onboard_user_records('00000000-0000-0000-0000-000000000205', 'X', 'cliente', p_client_id => gen_random_uuid(), p_client_name => 'Other')$q$),
      ('unknown organization', '23503',
       $q$select onboard_user_records('00000000-0000-0000-0000-000000000205', 'X', 'cliente', p_client_id => gen_random_uuid())$q$),
      ('organization for another role', '22023',
       $q$select onboard_user_records('00000000-0000-0000-0000-000000000205', 'X', 'operaciones', p_client_name => 'Other')$q$),
      ('driver without phone', '22023',
       $q$select onboard_user_records('00000000-0000-0000-0000-000000000205', 'X', 'conductor')$q$),
      ('blank name', '22023',
       $q$select onboard_user_records('00000000-0000-0000-0000-000000000205', '   ', 'operaciones')$q$),
      ('account that already has a profile', 'LT001',
       $q$select onboard_user_records('00000000-0000-0000-0000-000000000201', 'X', 'cliente', p_client_name => 'Other')$q$),
      ('new organization for a missing account', '23503',
       $q$select onboard_user_records(gen_random_uuid(), 'X', 'cliente', p_client_name => 'Orphan', p_client_rut => '76.000.000-0')$q$)
    ) as t(label, expected, query)
  loop
    state := null;
    begin
      execute attempt.query;
    exception when others then
      state := sqlstate;
    end;
    if state is distinct from attempt.expected then
      raise exception '%: expected %, got %', attempt.label, attempt.expected, coalesce(state, 'success');
    end if;
  end loop;

  if (select count(*) from clients) <> organizations
    or (select count(*) from profiles) <> profile_count then
    raise exception 'a rejected onboarding left data behind';
  end if;
end $$;

\echo 'organization names differing only in case or spacing are one name'
do $$
declare
  spaced text;
begin
  insert into clients (name, rut) values ('Spacing Test SA', '70000028-1');
  foreach spaced in array array[
    'spacing test sa', '  SPACING   Test SA ', E'Spacing\tTest\nSA\t', E'Spacing\u00a0Test SA\u00a0'
  ] loop
    if not organization_name_taken(spaced) then
      raise exception 'name not reported as taken: %', quote_literal(spaced);
    end if;
    begin
      insert into clients (name, rut) values (spaced, '70000029-K');
      raise exception 'duplicate name accepted: %', quote_literal(spaced);
    exception when unique_violation then
      null;
    end;
  end loop;
  if organization_name_taken('SpacingTest SA') then
    raise exception 'a different name reported as taken';
  end if;
end $$;

\echo 'a request discards only its own account, and only without a profile'
do $$
declare
  answer text;
begin
  answer := discard_account('00000000-0000-0000-0000-000000000201', 'mine');
  if answer <> 'in_use' or account_id('ops@onboarding.test') is null
    or not exists (select 1 from profiles where id = '00000000-0000-0000-0000-000000000201') then
    raise exception 'account in use: %', answer;
  end if;
  answer := discard_account('00000000-0000-0000-0000-000000000205', 'theirs');
  if answer <> 'not_owned' or account_id('rejected@onboarding.test') is null then
    raise exception 'account of another request: %', answer;
  end if;
  answer := discard_account('00000000-0000-0000-0000-000000000205', null);
  if answer <> 'not_owned' then
    raise exception 'request without an id: %', answer;
  end if;
  answer := discard_account('00000000-0000-0000-0000-000000000205', 'mine');
  if answer <> 'discarded' or account_id('rejected@onboarding.test') is not null then
    raise exception 'own account: %', answer;
  end if;
  -- An account that is already gone counts as discarded.
  if discard_account('00000000-0000-0000-0000-000000000205', 'mine') <> 'discarded' then
    raise exception 'missing account not reported as discarded';
  end if;
end $$;

reset role;

-- Accounts without a profile, as an invitation outside the application leaves them.
insert into auth.users (id, email, created_at, email_confirmed_at, last_sign_in_at) values
  ('00000000-0000-0000-0000-000000000211', 'orphan@onboarding.test', now() - interval '6 minutes', null, null),
  ('00000000-0000-0000-0000-000000000212', 'recent@onboarding.test', now() - interval '4 minutes', null, null),
  ('00000000-0000-0000-0000-000000000213', 'confirmed@onboarding.test', now() - interval '1 day', now(), null),
  ('00000000-0000-0000-0000-000000000214', 'used@onboarding.test', now() - interval '1 day', null, now()),
  ('00000000-0000-0000-0000-000000000215', 'undated@onboarding.test', null, null, null),
  ('00000000-0000-0000-0000-000000000216', 'banned@onboarding.test', now() - interval '1 day', null, null),
  ('00000000-0000-0000-0000-000000000217', 'unbanned@onboarding.test', now() - interval '1 day', null, null),
  ('00000000-0000-0000-0000-000000000218', 'phone@onboarding.test', now() - interval '1 day', null, null);
update auth.users set banned_until = now() + interval '1 day'
where id = '00000000-0000-0000-0000-000000000216';
update auth.users set banned_until = now() - interval '1 minute'
where id = '00000000-0000-0000-0000-000000000217';
update auth.users set phone_confirmed_at = now()
where id = '00000000-0000-0000-0000-000000000218';

set local role service_role;

\echo 'only an old account that never got a profile nor was activated is released'
do $$
declare
  item record;
  answer text;
begin
  for item in select * from (values
    ('00000000-0000-0000-0000-000000000201'::uuid, 'ops@onboarding.test', 'in_use'),
    ('00000000-0000-0000-0000-000000000212', 'recent@onboarding.test', 'recent'),
    ('00000000-0000-0000-0000-000000000213', 'confirmed@onboarding.test', 'activated'),
    ('00000000-0000-0000-0000-000000000214', 'used@onboarding.test', 'activated'),
    ('00000000-0000-0000-0000-000000000215', 'undated@onboarding.test', 'recent'),
    ('00000000-0000-0000-0000-000000000216', 'banned@onboarding.test', 'blocked'),
    ('00000000-0000-0000-0000-000000000217', 'unbanned@onboarding.test', 'released'),
    ('00000000-0000-0000-0000-000000000218', 'phone@onboarding.test', 'activated'),
    ('00000000-0000-0000-0000-000000000211', 'orphan@onboarding.test', 'released')
  ) as cases(id, email, expected) loop
    answer := release_orphan_account(item.id);
    if answer <> item.expected then
      raise exception '%: expected %, got %', item.email, item.expected, answer;
    end if;
    if (account_id(item.email) is null) <> (item.expected = 'released') then
      raise exception '%: wrong account removal', item.email;
    end if;
  end loop;
  -- An account that is already gone counts as released.
  if release_orphan_account('00000000-0000-0000-0000-000000000211') <> 'released' then
    raise exception 'missing account not reported as released';
  end if;
end $$;

rollback;
\echo 'ALL ONBOARDING CHECKS PASSED'
