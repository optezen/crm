-- Explicit opt-in for the whole database. Run as postgres.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists crm_scheduler;
revoke all on schema crm_scheduler from public, anon, authenticated, service_role;

create or replace function crm_scheduler.tick(kind text)
returns void language plpgsql security invoker set search_path = '' as $$
declare stats jsonb;
begin
  case kind
    when 'automation' then stats := public.automation_tick(500, 20);
    when 'maintenance' then stats := public.maintenance_tick();
    else raise exception 'Unsupported worker';
  end case;
  perform public.worker_heartbeat(kind, 'supabase-cron', 'v1', stats, null);
end $$;
revoke all on function crm_scheduler.tick(text) from public, anon, authenticated, service_role;

create or replace function crm_scheduler.invoke_integrations()
returns void language plpgsql security invoker set search_path = '' as $$
declare token text; endpoint text;
begin
  select decrypted_secret into strict token from vault.decrypted_secrets where name='crm_scheduler_token';
  select decrypted_secret into strict endpoint from vault.decrypted_secrets where name='crm_scheduler_url';
  if endpoint is null or endpoint !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' or token is null or length(token)<32 then
    raise exception 'Invalid CRM scheduler configuration';
  end if;
  perform net.http_post(url := endpoint || '/functions/v1/crm-integrations',
    headers := jsonb_build_object('Content-Type','application/json','x-crm-scheduler',token),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
end $$;
revoke all on function crm_scheduler.invoke_integrations() from public, anon, authenticated, service_role;
select cron.schedule('crm-automation','5 seconds', $job$select crm_scheduler.tick('automation')$job$);
select cron.schedule('crm-maintenance','* * * * *', $job$select crm_scheduler.tick('maintenance')$job$);
select cron.schedule('crm-integrations','* * * * *', $job$select crm_scheduler.invoke_integrations()$job$);
commit;
