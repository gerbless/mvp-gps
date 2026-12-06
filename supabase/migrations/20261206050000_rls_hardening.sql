-- 20261206050000_rls_hardening.sql
-- Row level security by role and by client (MVP-28).
-- Closes the gaps found auditing the policies: a client could create an already approved
-- request, a driver could file an incident in another driver's name, the anonymous role kept
-- table permissions that only row level security held back, the server could truncate the
-- business tables, and the public evidence link had no resolver.

-- =====================================================================
-- A client files requests for its own organization, it does not decide them
-- =====================================================================
-- Approving or rejecting is for operations; a client's request always starts as 'enviada'.
drop policy requests_cliente_insert on transport_requests;
create policy requests_cliente_insert on transport_requests
  for insert with check (
    app_role() = 'cliente'
    and client_id = app_client_id()
    and created_by = auth.uid()
    and status = 'enviada'
    and reject_reason is null
    -- The sites it names are its own: the policy reads sites as the client, so another
    -- organization's site is invisible here and refused.
    and (origin_site_id is null
      or exists (select 1 from sites s where s.id = origin_site_id and s.client_id = app_client_id()))
    and (destination_site_id is null
      or exists (select 1 from sites s where s.id = destination_site_id and s.client_id = app_client_id()))
  );

-- =====================================================================
-- An incident is signed by the driver who files it
-- =====================================================================
drop policy incidents_conductor_insert on incidents;
create policy incidents_conductor_insert on incidents
  for insert with check (
    app_role() = 'conductor'
    and app_is_trip_driver(trip_id)
    and created_by = auth.uid()
  );

-- =====================================================================
-- Minimum permissions for the API roles
-- =====================================================================
-- Anonymous callers read and write nothing in public: they enter through Edge Functions or
-- security definer functions, never through the tables. Row level security stays on as the
-- second barrier for signed-in roles.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- Row level security does not cover TRUNCATE, which also skips every row trigger. The server
-- writes rows one by one, so it does not need it (the API roles lost it in MVP-19).
revoke truncate on all tables in schema public from service_role;
alter default privileges in schema public revoke truncate on tables from service_role;

-- =====================================================================
-- Public evidence link
-- =====================================================================
-- Takes the SHA-256 of the token and returns the code of the trip and its evidence, nothing
-- else: no driver, vehicle, signer, location, client, author or file hash. A link that does not
-- exist, expired or was revoked returns nothing, whatever the cause. Every valid resolution is
-- recorded, also when the trip has no evidence yet. Expiry is measured with the clock and not
-- with the transaction start, so a long transaction cannot keep a link alive.
-- Only the server runs it: the Edge Function that serves the link (E8) does so with the
-- service role, which keeps anyone else from calling it directly without limits.
create function resolve_evidence_link(p_token_hash text)
returns table (
  trip_code   text,
  evidence_id uuid,
  stage       evidence_stage,
  kind        evidence_kind,
  storage_path text,
  created_at  timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link evidence_links;
begin
  select l.* into v_link
  from evidence_links l
  where l.token_hash = p_token_hash
    and l.revoked_at is null
    and l.expires_at > clock_timestamp();

  if not found then
    return;
  end if;

  insert into link_accesses (link_id) values (v_link.id);

  return query
    select t.code, e.id, e.stage, e.kind, e.storage_path, e.created_at
    from evidence e
    join trips t on t.id = e.trip_id
    where e.trip_id = v_link.trip_id
    order by e.created_at, e.id;
end;
$$;

revoke execute on function resolve_evidence_link(text) from public, anon, authenticated;
grant execute on function resolve_evidence_link(text) to service_role;
