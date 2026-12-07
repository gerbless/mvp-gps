-- =====================================================================
-- Approving and rejecting a transport request (MVP-36)
-- =====================================================================
-- Operations decides on a sent request: approve it or reject it with a reason. The rule lives
-- here, with the permissions of the person who calls (row level security stays the authority).
-- Nothing here changes or removes existing data: the new columns start empty.

-- Who decided and when. A request decided before this migration has neither.
alter table transport_requests
  add column decided_by uuid references profiles (id),
  add column decided_at timestamptz;

alter table transport_requests add constraint transport_requests_decision_pair
  check ((decided_by is null) = (decided_at is null));

-- decide_transport_request(request, decision, reason) -> the state the request is in
-- decision: 'aprobada' or 'rechazada'. A rejection needs a reason of 1 to 500 characters once the
-- blanks around it are taken out; an approval ignores it.
-- Only a sent request is decided. Repeating the decision it already has changes nothing (so a
-- retry or a double tap is harmless); the opposite decision, or any other state, is refused.
create function decide_transport_request(
  p_request_id uuid,
  p_decision   text,
  p_reason     text
)
returns request_status
language plpgsql security invoker set search_path = public, pg_temp
as $$
declare
  current_row transport_requests;
  reason      text := regexp_replace(coalesce(p_reason, ''), '^[[:space:]\u00a0]+|[[:space:]\u00a0]+$', '', 'g');
begin
  if app_role() is distinct from 'operaciones' then
    raise exception 'operations only' using errcode = '42501';
  end if;

  if p_decision is null or p_decision not in ('aprobada', 'rechazada') then
    raise exception 'decide to approve or to reject' using errcode = 'LT501';
  end if;

  -- The lock makes two people deciding at once take turns: the second one finds it decided.
  select * into current_row from transport_requests where id = p_request_id for update;
  if not found then
    raise exception 'there is no such request' using errcode = 'LT502';
  end if;

  if p_decision = 'rechazada' and (reason = '' or length(reason) > 500) then
    raise exception 'a rejection needs a reason of up to 500 characters' using errcode = 'LT503';
  end if;

  if current_row.status::text = p_decision then
    return current_row.status;
  end if;

  if current_row.status <> 'enviada' then
    raise exception 'this request was already decided' using errcode = 'LT504';
  end if;

  update transport_requests
  set status = p_decision::request_status,
      reject_reason = case when p_decision = 'rechazada' then reason else null end,
      decided_by = auth.uid(),
      decided_at = now()
  where id = p_request_id;

  return p_decision::request_status;
end;
$$;

revoke execute on function decide_transport_request(uuid, text, text) from public, anon;
grant execute on function decide_transport_request(uuid, text, text) to authenticated;
