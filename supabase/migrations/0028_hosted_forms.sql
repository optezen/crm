-- 0028: Hosted lead form (a public page / iframe a business puts on its site; no secret in the browser).
--
-- Security model (read before changing):
--   * The browser can hold no secret, and the Supabase anon key is PUBLIC, so anyone could call a public database function directly. The submit function
--     therefore requires the GATEWAY secret (only the Optizen web server has it, same pattern as provider webhooks). The server route verifies the CAPTCHA
--     (Cloudflare Turnstile), the honeypot and the Origin first; without the gateway secret nobody can skip those checks by calling the database.
--   * Off by default. An owner/admin switches it on per connection (config.hosted_form = true). Disconnecting a connection switches it off again.
--   * Only a fixed set of fields is accepted, each with a length cap. Everything else is dropped, never stored.
--   * Spam limits: a per-connection cap and a per-visitor cap. The visitor key is an HMAC of the IP computed by the server; the IP itself is never stored,
--     and the counter rows are purged after one day (integration_purge).
--   * The public info function returns only {enabled, business name}: nothing about the connection, secret, or other tenants.
-- Additive: 0001-0027 are untouched (two functions are replaced with CREATE OR REPLACE and keep their existing grants).

-- ---------- config: owners/admins can switch the hosted form on or off ----------
create or replace function public.integration_set_config(p_org uuid, p_conn uuid, p_config jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c public.integration_connections; v jsonb := '{}'::jsonb;
begin
  perform public.integration_admin(p_org); c := public.integration_get(p_org, p_conn);
  if jsonb_typeof(p_config) is distinct from 'object' then raise exception 'Invalid configuration.' using errcode = '22023'; end if;
  if p_config ? 'rate_limit_per_min' then
    if (p_config->>'rate_limit_per_min') !~ '^[0-9]{1,3}$' or (p_config->>'rate_limit_per_min')::int not between 1 and 600 then raise exception 'The rate limit must be between 1 and 600 per minute.' using errcode = '22023'; end if;
    v := v || jsonb_build_object('rate_limit_per_min', (p_config->>'rate_limit_per_min')::int); end if;
  if p_config ? 'allow_query_key' then
    if jsonb_typeof(p_config->'allow_query_key') is distinct from 'boolean' then raise exception 'allow_query_key must be true or false.' using errcode = '22023'; end if;
    v := v || jsonb_build_object('allow_query_key', p_config->'allow_query_key'); end if;
  if p_config ? 'hosted_form' then
    if c.provider <> 'website_forms' then raise exception 'Only website form connections have a hosted form.' using errcode = '22023'; end if;
    if jsonb_typeof(p_config->'hosted_form') is distinct from 'boolean' then raise exception 'hosted_form must be true or false.' using errcode = '22023'; end if;
    if (p_config->'hosted_form')::boolean and c.status = 'not_connected' then raise exception 'This connection is disconnected. Rotate its secret to enable it again first.' using errcode = '22023'; end if;
    v := v || jsonb_build_object('hosted_form', p_config->'hosted_form');
    insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, (select auth.uid()), 'integration.hosted_form_' || case when (p_config->'hosted_form')::boolean then 'enabled' else 'disabled' end, jsonb_build_object('connection_id', p_conn)); end if;
  if c.provider = 'whatsapp' then
    if p_config ? 'provider' then
      if p_config->>'provider' not in ('meta_cloud','interakt') then raise exception 'Choose Meta Cloud API or Interakt.' using errcode = '22023'; end if;
      v := v || jsonb_build_object('provider', p_config->>'provider'); end if;
    if p_config ? 'template_name' or p_config ? 'template_language' then
      if coalesce(p_config->>'template_name', '') !~ '^[a-z0-9_]{1,100}$' or coalesce(p_config->>'template_language', '') !~ '^[a-z]{2}(_[A-Z]{2})?$' then raise exception 'Enter the approved template name (lowercase, digits, underscore) and language code such as en or en_US.' using errcode = '22023'; end if;
      v := v || jsonb_build_object('template_name', p_config->>'template_name', 'template_language', p_config->>'template_language'); end if;
    if p_config ? 'default_country_code' then
      if p_config->>'default_country_code' !~ '^[0-9]{1,3}$' then raise exception 'The default country code is 1 to 3 digits, for example 91.' using errcode = '22023'; end if;
      v := v || jsonb_build_object('default_country_code', p_config->>'default_country_code'); end if;
    if p_config ? 'phone_number_id' then
      if p_config->>'phone_number_id' !~ '^[0-9]{5,30}$' then raise exception 'The phone number id is a number from Meta.' using errcode = '22023'; end if;
      v := v || jsonb_build_object('phone_number_id', p_config->>'phone_number_id'); end if;
  end if;
  update public.integration_connections set config = (config || v), updated_at = now() where id = p_conn;
end $$;

-- disconnecting also switches the hosted form off, so rotating the secret later never silently re-opens a public form
create or replace function public.integration_disconnect(p_org uuid, p_conn uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.integration_connections;
begin
  perform public.integration_admin(p_org); c := public.integration_get(p_org, p_conn);
  update public.integration_connections set status = 'not_connected', secret_hash = null, last_error = null, config = config - 'hosted_form', updated_at = now() where id = p_conn;
  delete from public.integration_credentials where connection_id = p_conn;
  update public.integration_assets set selected = false where connection_id = p_conn;
  insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, (select auth.uid()), 'integration.disconnected', jsonb_build_object('connection_id', p_conn, 'provider', c.provider));
end $$;

-- ---------- what the public page may learn ----------
create or replace function public.integration_public_form_info(p_public_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_name text;
begin
  if coalesce(p_public_id, '') !~ '^[a-z0-9]{16}$' then return jsonb_build_object('enabled', false); end if;
  select o.name into v_name from public.integration_connections c join public.organizations o on o.id = c.organization_id
    where c.public_id = p_public_id and c.provider = 'website_forms' and c.status <> 'not_connected' and c.secret_hash is not null and coalesce((c.config->>'hosted_form')::boolean, false);
  if not found then return jsonb_build_object('enabled', false); end if;
  return jsonb_build_object('enabled', true, 'business', left(v_name, 80));
end $$;

-- ---------- the submission ----------
-- p_client_key: hex HMAC of the visitor's address, computed by the web server (never the address itself).
-- Returns {status: created|duplicate|rejected|unavailable|unauthorized|rate_limited, ...}; refusals are RETURNED (not raised) so counters commit.
create or replace function public.integration_ingest_public_form(p_public_id text, p_gateway_secret text, p_payload jsonb, p_idem text, p_meta jsonb, p_client_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.integration_connections; v_key text := nullif(btrim(coalesce(p_idem, '')), ''); v_clean jsonb := '{}'::jsonb; v_meta jsonb; v_hash text; v_ev uuid; v_res jsonb; v_dup record; k text; v text;
  -- the ONLY accepted fields and their maximum lengths
  v_caps constant jsonb := '{"name":120,"email":254,"phone":40,"message":2000,"utm_source":200,"utm_medium":200,"utm_campaign":200,"utm_term":200,"utm_content":200,"gclid":200,"fbclid":200,"page_url":500}';
begin
  if (select coalesce(sum(n), 0) from public.integration_rate_limits where key = 'gateway-fail' and window_start = date_trunc('minute', now())) > 30 then return jsonb_build_object('status', 'rate_limited'); end if;
  if not exists (select 1 from public.integration_gateway where secret_hash = public.integration_sha256(p_gateway_secret)) then
    perform public.integration_hit('gateway-fail', 1000000); return jsonb_build_object('status', 'unauthorized'); end if;
  if coalesce(p_public_id, '') !~ '^[a-z0-9]{16}$' or coalesce(p_client_key, '') !~ '^[0-9a-f]{32,128}$' or v_key is null or char_length(v_key) > 100 then return jsonb_build_object('status', 'unavailable'); end if;

  select * into c from public.integration_connections where public_id = p_public_id and provider = 'website_forms';
  if not found or c.status = 'not_connected' or c.secret_hash is null or not coalesce((c.config->>'hosted_form')::boolean, false) then return jsonb_build_object('status', 'unavailable'); end if;

  if not public.integration_hit('hc:' || c.id || ':' || p_client_key, 5) then return jsonb_build_object('status', 'rate_limited', 'reason', 'Too many submissions from this device. Please try again in a minute.'); end if;
  if not public.integration_hit('hosted:' || c.id, least(coalesce((c.config->>'rate_limit_per_min')::int, 60), 30)) then return jsonb_build_object('status', 'rate_limited', 'reason', 'This form is receiving too many submissions right now. Please try again shortly.'); end if;

  if jsonb_typeof(p_payload) is distinct from 'object' then return jsonb_build_object('status', 'rejected', 'reason', 'The submission was not understood.'); end if;
  for k in select jsonb_object_keys(v_caps) loop
    if jsonb_typeof(p_payload->k) = 'string' then
      v := btrim(left(p_payload->>k, (v_caps->>k)::int));
      if v <> '' then v_clean := v_clean || jsonb_build_object(k, v); end if;
    end if;
  end loop;
  -- caller-supplied meta is limited to three text keys; 'provider' is set here so a caller can never forge attribution
  v_meta := jsonb_build_object('referrer', left(coalesce(p_meta->>'referrer', ''), 500), 'page_url', left(coalesce(p_meta->>'page_url', v_clean->>'page_url', ''), 500),
    'user_agent', left(coalesce(p_meta->>'user_agent', ''), 300), 'provider', jsonb_build_object('via', 'hosted_form'));

  v_hash := public.integration_sha256(v_clean::text);
  perform pg_advisory_xact_lock(hashtext('integ:' || c.id::text || ':' || v_key));
  select id, lead_id, status into v_dup from public.integration_webhook_events where connection_id = c.id and kind = 'form_submission' and dedupe_key = 'k:' || v_key order by received_at limit 1;
  if found then
    if v_dup.status = 'rejected' then return jsonb_build_object('status', 'rejected', 'duplicate', true, 'reason', 'This submission was already received and could not be used.'); end if;
    return jsonb_build_object('status', 'duplicate', 'lead_id', v_dup.lead_id);
  end if;

  insert into public.integration_webhook_events (organization_id, connection_id, provider, kind, dedupe_key, payload_hash, payload, signature_verified, status, attempts)
    values (c.organization_id, c.id, 'website_forms', 'form_submission', 'k:' || v_key, v_hash, v_clean, true, 'received', 1) returning id into v_ev;
  v_res := public.integration_submit(c, v_clean, v_meta);
  if v_res->>'status' = 'created' then
    update public.integration_webhook_events set status = 'processed', processed_at = now(), lead_id = (v_res->>'lead_id')::uuid where id = v_ev;
    update public.integration_connections set status = 'connected', last_event_at = now(), last_error = null, updated_at = now() where id = c.id;
  else
    update public.integration_webhook_events set status = 'rejected', processed_at = now(), last_error = left(v_res->>'reason', 500) where id = v_ev;
    perform public.integration_log_error(c.organization_id, c.id, 'website_forms', 'rejected', v_res->>'reason', jsonb_build_object('event_id', v_ev, 'via', 'hosted_form'));
    update public.integration_connections set last_event_at = now(), last_error = left(v_res->>'reason', 500), last_error_at = now() where id = c.id;
  end if;
  return jsonb_build_object('status', v_res->>'status', 'lead_id', v_res->'lead_id', 'reason', v_res->'reason');
end $$;

revoke all on function public.integration_public_form_info(text), public.integration_ingest_public_form(text, text, jsonb, text, jsonb, text) from public;
grant execute on function public.integration_public_form_info(text), public.integration_ingest_public_form(text, text, jsonb, text, jsonb, text) to anon, authenticated, service_role;
