-- Approving a request creates its trip (MVP-37).
--
-- decide_transport_request now also makes the trip of the request it approves, in the same
-- transaction: a request is never approved without its trip, and a rejection makes none. The
-- trip is born pendiente (the trips_creation_guard trigger demands it), with the client of the
-- request and the next V-nnnn code. Its creation key is the request, so a repeated approval means
-- "the trip already exists" and never makes a second one (RB-11). Nothing else about the function
-- changes: same arguments, same permissions, same errors.
create or replace function decide_transport_request(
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

  if p_decision = 'aprobada' then
    insert into trips (request_id, client_id, creation_key)
    values (p_request_id, current_row.client_id, p_request_id::text)
    on conflict (creation_key) where creation_key is not null do nothing;
  end if;

  return p_decision::request_status;
end;
$$;

revoke execute on function decide_transport_request(uuid, text, text) from public, anon;
grant execute on function decide_transport_request(uuid, text, text) to authenticated;

-- The requests approved before this change have no trip yet: give each its one trip, oldest
-- first so the codes follow the order of approval. Running it again changes nothing.
insert into trips (request_id, client_id, creation_key)
select r.id, r.client_id, r.id::text
from transport_requests r
where r.status = 'aprobada'
  and not exists (select 1 from trips t where t.request_id = r.id)
order by r.decided_at nulls first, r.created_at, r.id
on conflict (creation_key) where creation_key is not null do nothing;
