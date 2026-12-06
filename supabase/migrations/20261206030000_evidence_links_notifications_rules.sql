-- 20261206030000_evidence_links_notifications_rules.sql
-- MVP-26: valid evidence, one-way evidence links and delivery status derived from attempts.
-- Error codes: LT311 existing data breaks a rule, LT312 evidence link, LT313 notification.

-- =====================================================================
-- Existing data must already follow the rules; nothing is rewritten.
-- =====================================================================
do $$
begin
  if exists (select 1 from evidence where storage_path !~ '\S') then
    raise exception 'evidence exists with an empty path' using errcode = 'LT311';
  end if;
  if exists (select 1 from evidence group by storage_path having count(*) > 1) then
    raise exception 'evidence exists with a repeated path' using errcode = 'LT311';
  end if;
  if exists (
    select 1 from evidence
    where signer_name is not null
      and not (stage = 'entrega' and kind = 'documento' and signer_name ~ '\S')
  ) then
    raise exception 'evidence exists with a signer where it does not belong' using errcode = 'LT311';
  end if;
  if exists (select 1 from evidence_links where token_hash !~ '^[0-9a-f]{64}$') then
    raise exception 'evidence links exist with a hash that is not a SHA-256' using errcode = 'LT311';
  end if;
  if exists (select 1 from evidence_links where expires_at <= created_at) then
    raise exception 'evidence links exist that expire before they are created' using errcode = 'LT311';
  end if;
  if exists (
    select 1 from notifications
    where recipient !~ '\S' or dedupe_key !~ '\S' or (event <> 'bodega_alerta' and trip_id is null)
  ) then
    raise exception 'incomplete notifications exist' using errcode = 'LT311';
  end if;
  if exists (
    select 1 from notification_attempts
    where status = 'pendiente' or (status = 'fallido' and coalesce(error !~ '\S', true))
  ) then
    raise exception 'invalid delivery attempts exist' using errcode = 'LT311';
  end if;
end $$;

-- =====================================================================
-- Evidence: server date, path with text and unique, signer only on the delivery document
-- =====================================================================
alter table evidence
  add constraint evidence_path_not_blank check (storage_path ~ '\S'),
  add constraint evidence_signer_only_on_delivery_document check (
    signer_name is null
    or (stage = 'entrega' and kind = 'documento' and signer_name ~ '\S')
  );

create unique index evidence_storage_path_key on evidence (storage_path);

create function stamp_evidence()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.created_at := clock_timestamp();
  return new;
end;
$$;

create trigger evidence_stamp
  before insert on evidence
  for each row execute function stamp_evidence();

-- =====================================================================
-- Evidence links: SHA-256 hash, expiry after creation, only a one-way revocation
-- =====================================================================
alter table evidence_links
  add constraint evidence_links_token_hash_sha256 check (token_hash ~ '^[0-9a-f]{64}$'),
  add constraint evidence_links_expiry_after_creation check (expires_at > created_at);

create function guard_evidence_link()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'an evidence link is revoked, never deleted' using errcode = 'LT312';
  end if;

  if tg_op = 'INSERT' then
    if new.revoked_at is not null then
      raise exception 'an evidence link starts valid' using errcode = 'LT312';
    end if;
    new.created_at := clock_timestamp();
    return new;
  end if;

  -- UPDATE: the only change allowed is revoking a link that is still valid.
  if old.revoked_at is not null or new.revoked_at is null
     or (new.id, new.trip_id, new.token_hash, new.expires_at, new.created_at)
        is distinct from (old.id, old.trip_id, old.token_hash, old.expires_at, old.created_at) then
    raise exception 'an evidence link can only be revoked, once' using errcode = 'LT312';
  end if;
  new.revoked_at := clock_timestamp();
  return new;
end;
$$;

create trigger evidence_links_guard
  before insert or update or delete on evidence_links
  for each row execute function guard_evidence_link();

-- =====================================================================
-- Notifications: complete, permanent, status derived from the attempts
-- =====================================================================
-- The column is already not null since the first migration; stating it keeps this rule
-- complete in one place and makes the check below meaningful (a check passes on NULL).
alter table notifications
  alter column recipient set not null,
  alter column dedupe_key set not null;

alter table notifications
  add constraint notifications_recipient_not_blank check (recipient ~ '\S'),
  add constraint notifications_dedupe_key_not_blank check (dedupe_key ~ '\S'),
  add constraint notifications_trip_required check (event = 'bodega_alerta' or trip_id is not null);

alter table notification_attempts
  add constraint notification_attempts_status_final check (status in ('enviado', 'fallido')),
  add constraint notification_attempts_error_required check (
    status <> 'fallido' or coalesce(error ~ '\S', false)
  );

create function guard_notification()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a notification is never deleted' using errcode = 'LT313';
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pendiente' then
      raise exception 'a notification starts pending' using errcode = 'LT313';
    end if;
    new.created_at := clock_timestamp();
    return new;
  end if;

  -- UPDATE: only the delivery status, and only from the attempt trigger.
  if pg_trigger_depth() < 2
     or (new.id, new.trip_id, new.channel, new.event, new.recipient, new.dedupe_key, new.created_at)
        is distinct from (old.id, old.trip_id, old.channel, old.event, old.recipient, old.dedupe_key, old.created_at) then
    raise exception 'delivery attempts set the notification status; nothing else changes' using errcode = 'LT313';
  end if;
  return new;
end;
$$;

create trigger notifications_guard
  before insert or update or delete on notifications
  for each row execute function guard_notification();

-- A sent notification takes no more attempts. The row lock serializes simultaneous attempts.
create function guard_notification_attempt()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_status notify_status;
begin
  select status into current_status
  from notifications
  where id = new.notification_id
  for update;

  -- The status only changes after the whole statement, so rows of one multi-row insert
  -- must also look at the sent attempts that statement has already written.
  if current_status = 'enviado'
     or exists (
       select 1 from notification_attempts
       where notification_id = new.notification_id and status = 'enviado'
     ) then
    raise exception 'the notification was already sent and takes no more attempts' using errcode = 'LT313';
  end if;
  new.attempted_at := clock_timestamp();
  return new;
end;
$$;

create trigger notification_attempts_guard
  before insert on notification_attempts
  for each row execute function guard_notification_attempt();

create function sync_notification_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update notifications set status = new.status where id = new.notification_id;
  return new;
end;
$$;

create trigger notification_attempts_sync_status
  after insert on notification_attempts
  for each row execute function sync_notification_status();

-- =====================================================================
-- Only the triggers run these functions
-- =====================================================================
revoke execute on function stamp_evidence() from public, anon, authenticated, service_role;
revoke execute on function guard_evidence_link() from public, anon, authenticated, service_role;
revoke execute on function guard_notification() from public, anon, authenticated, service_role;
revoke execute on function guard_notification_attempt() from public, anon, authenticated, service_role;
revoke execute on function sync_notification_status() from public, anon, authenticated, service_role;
