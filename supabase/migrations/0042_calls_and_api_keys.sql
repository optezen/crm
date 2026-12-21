-- 0042: Call Logging, Outgoing Webhooks, and API Keys (owner/admin gated, hash-only storage).

create table public.crm_calls (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  owner_id uuid not null,
  direction text not null default 'outbound' check (direction in ('outbound','inbound')),
  phone_number text not null check (char_length(phone_number) between 3 and 40),
  duration_sec integer not null default 0 check (duration_sec between 0 and 86400),
  outcome text not null default 'answered' check (outcome in ('answered','no_answer','voicemail','busy','wrong_number','meeting_booked')),
  notes text check (char_length(notes) <= 2000),
  called_at timestamptz not null default now(),
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index crm_calls_org_idx on public.crm_calls (organization_id, called_at desc);

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  key_prefix text not null check (char_length(key_prefix) between 4 and 20),
  key_hash text not null,
  scopes text[] not null default array['leads:read','leads:write'],
  active boolean not null default true,
  last_used_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index api_keys_org_idx on public.api_keys (organization_id, created_at desc);

create table public.outgoing_webhooks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  target_url text not null check (target_url ~ '^https://'),
  events text[] not null default array['lead.created','blueprint.transitioned'],
  active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index outgoing_webhooks_org_idx on public.outgoing_webhooks (organization_id, created_at desc);

alter table public.crm_calls enable row level security;
alter table public.api_keys enable row level security;
alter table public.outgoing_webhooks enable row level security;

create policy crm_calls_read on public.crm_calls for select to authenticated using (public.is_org_member(organization_id));
create policy api_keys_read on public.api_keys for select to authenticated using (public.org_role(organization_id) in ('owner','admin'));
create policy outgoing_webhooks_read on public.outgoing_webhooks for select to authenticated using (public.org_role(organization_id) in ('owner','admin'));

revoke all on public.crm_calls, public.api_keys, public.outgoing_webhooks from anon, authenticated;
grant select on public.crm_calls, public.outgoing_webhooks to authenticated;
grant select (id, organization_id, name, key_prefix, scopes, active, last_used_at, created_by, created_at) on public.api_keys to authenticated;

create or replace function public.call_log_create(
  p_org uuid,
  p_phone text,
  p_direction text default 'outbound',
  p_outcome text default 'answered',
  p_duration_sec integer default 0,
  p_notes text default null,
  p_lead_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_phone text := btrim(coalesce(p_phone, ''));
begin
  perform public.crm_member_role(p_org);
  if char_length(v_phone) not between 3 and 40 then raise exception 'Enter a valid phone number.' using errcode = '22023'; end if;
  insert into public.crm_calls (organization_id, lead_id, owner_id, direction, phone_number, duration_sec, outcome, notes, created_by)
    values (p_org, p_lead_id, v_uid, coalesce(p_direction, 'outbound'), v_phone, greatest(0, least(coalesce(p_duration_sec, 0), 86400)), coalesce(p_outcome, 'answered'), nullif(btrim(coalesce(p_notes, '')), ''), v_uid)
    returning id into v_id;
  if p_lead_id is not null then
    insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
      values (p_org, p_lead_id, v_uid, 'note', 'Call (' || coalesce(p_outcome, 'answered') || '): ' || coalesce(nullif(btrim(p_notes), ''), v_phone), jsonb_build_object('call_id', v_id, 'duration_sec', coalesce(p_duration_sec, 0)));
  end if;
  return v_id;
end $$;

create or replace function public.api_key_create(p_org uuid, p_name text, p_scopes text[] default array['leads:read','leads:write'])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text := public.crm_member_role(p_org); v_raw text; v_prefix text; v_id uuid;
begin
  if v_role not in ('owner','admin') then raise exception 'Only owners and admins can create API keys.' using errcode = '42501'; end if;
  v_raw := 'optz_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_prefix := left(v_raw, 12);
  insert into public.api_keys (organization_id, name, key_prefix, key_hash, scopes, created_by)
    values (p_org, left(btrim(p_name), 80), v_prefix, encode(sha256(convert_to(v_raw, 'UTF8')), 'hex'), coalesce(p_scopes, array['leads:read']), v_uid)
    returning id into v_id;
  insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, v_uid, 'api_key.created', jsonb_build_object('api_key_id', v_id));
  return jsonb_build_object('id', v_id, 'prefix', v_prefix, 'secret', v_raw);
end $$;

create or replace function public.api_key_revoke(p_org uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.crm_member_role(p_org) not in ('owner','admin') then raise exception 'Only owners and admins can revoke API keys.' using errcode = '42501'; end if;
  update public.api_keys set active = false where id = p_id and organization_id = p_org;
end $$;

create or replace function public.webhook_create(p_org uuid, p_name text, p_url text, p_events text[] default array['lead.created','blueprint.transitioned'])
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if public.crm_member_role(p_org) not in ('owner','admin') then raise exception 'Only owners and admins can manage webhooks.' using errcode = '42501'; end if;
  if coalesce(p_url, '') !~ '^https://' then raise exception 'Webhook URL must start with https://.' using errcode = '22023'; end if;
  insert into public.outgoing_webhooks (organization_id, name, target_url, events, created_by)
    values (p_org, left(btrim(p_name), 80), btrim(p_url), coalesce(p_events, array['lead.created']), v_uid)
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.webhook_toggle(p_org uuid, p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.crm_member_role(p_org) not in ('owner','admin') then raise exception 'Only owners and admins can manage webhooks.' using errcode = '42501'; end if;
  update public.outgoing_webhooks set active = coalesce(p_active, false) where id = p_id and organization_id = p_org;
end $$;

revoke all on function public.call_log_create(uuid, text, text, text, integer, text, uuid),
  public.api_key_create(uuid, text, text[]),
  public.api_key_revoke(uuid, uuid),
  public.webhook_create(uuid, text, text, text[]),
  public.webhook_toggle(uuid, uuid, boolean) from public, anon;
grant execute on function public.call_log_create(uuid, text, text, text, integer, text, uuid),
  public.api_key_create(uuid, text, text[]),
  public.api_key_revoke(uuid, uuid),
  public.webhook_create(uuid, text, text, text[]),
  public.webhook_toggle(uuid, uuid, boolean) to authenticated;
