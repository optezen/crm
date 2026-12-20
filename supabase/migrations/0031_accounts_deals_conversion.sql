-- 0031: Core CRM Expansion — Accounts (Companies), Deals (Sales Pipeline with Weighted Forecasting),
-- and 1-Click Atomic Lead Conversion (Lead -> Contact + Account + Deal).

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  owner_id uuid,
  name text not null check (char_length(name) between 1 and 120),
  industry text check (char_length(industry) <= 80),
  website text check (char_length(website) <= 200),
  phone text check (char_length(phone) <= 40),
  notes text check (char_length(notes) <= 2000),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index accounts_org_idx on public.accounts (organization_id, created_at desc);

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  owner_id uuid,
  account_id uuid references public.accounts(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  title text not null check (char_length(title) between 1 and 140),
  amount numeric(14,2) not null default 0 check (amount >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  stage text not null default 'Qualification' check (stage in ('Qualification','Discovery','Proposal','Negotiation','Closed Won','Closed Lost')),
  win_probability integer not null default 20 check (win_probability between 0 and 100),
  expected_close_date date,
  lost_reason text check (char_length(lost_reason) <= 300),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index deals_org_stage_idx on public.deals (organization_id, stage, created_at desc);

alter table public.accounts enable row level security;
alter table public.deals enable row level security;

create policy accounts_read on public.accounts for select to authenticated using (public.is_org_member(organization_id));
create policy deals_read on public.deals for select to authenticated using (public.is_org_member(organization_id));

revoke all on public.accounts, public.deals from anon, authenticated;
grant select on public.accounts, public.deals to authenticated;

create or replace function public.account_create(
  p_org uuid, p_name text, p_industry text default null, p_website text default null, p_phone text default null, p_notes text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_name text := btrim(coalesce(p_name, ''));
begin
  perform public.crm_member_role(p_org);
  if char_length(v_name) not between 1 and 120 then raise exception 'Account name is required (1-120 characters).' using errcode = '22023'; end if;
  insert into public.accounts (organization_id, owner_id, name, industry, website, phone, notes, created_by)
    values (p_org, v_uid, v_name, nullif(btrim(coalesce(p_industry, '')), ''), nullif(btrim(coalesce(p_website, '')), ''), nullif(btrim(coalesce(p_phone, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''), v_uid)
    returning id into v_id;
  insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, v_uid, 'account.created', jsonb_build_object('account_id', v_id));
  return v_id;
end $$;

create or replace function public.deal_create(
  p_org uuid, p_title text, p_amount numeric default 0, p_currency text default 'INR', p_stage text default 'Qualification',
  p_expected_close_date date default null, p_account_id uuid default null, p_contact_id uuid default null, p_lead_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_title text := btrim(coalesce(p_title, '')); v_prob integer;
begin
  perform public.crm_member_role(p_org);
  if char_length(v_title) not between 1 and 140 then raise exception 'Deal title is required.' using errcode = '22023'; end if;
  v_prob := case p_stage when 'Qualification' then 20 when 'Discovery' then 40 when 'Proposal' then 60 when 'Negotiation' then 80 when 'Closed Won' then 100 when 'Closed Lost' then 0 else 20 end;
  insert into public.deals (organization_id, owner_id, account_id, contact_id, lead_id, title, amount, currency, stage, win_probability, expected_close_date, created_by)
    values (p_org, v_uid, p_account_id, p_contact_id, p_lead_id, v_title, greatest(0, coalesce(p_amount, 0)), coalesce(nullif(upper(btrim(p_currency)), ''), 'INR'), coalesce(p_stage, 'Qualification'), v_prob, p_expected_close_date, v_uid)
    returning id into v_id;
  insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, v_uid, 'deal.created', jsonb_build_object('deal_id', v_id, 'amount', p_amount));
  return v_id;
end $$;

create or replace function public.deal_set_stage(p_org uuid, p_deal_id uuid, p_stage text, p_lost_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_prob integer;
begin
  perform public.crm_member_role(p_org);
  if p_stage not in ('Qualification','Discovery','Proposal','Negotiation','Closed Won','Closed Lost') then
    raise exception 'Invalid deal stage.' using errcode = '22023'; end if;
  v_prob := case p_stage when 'Qualification' then 20 when 'Discovery' then 40 when 'Proposal' then 60 when 'Negotiation' then 80 when 'Closed Won' then 100 else 0 end;
  update public.deals set stage = p_stage, win_probability = v_prob, lost_reason = coalesce(nullif(btrim(p_lost_reason), ''), lost_reason), updated_at = now()
    where id = p_deal_id and organization_id = p_org;
  if not found then raise exception 'Deal not found.' using errcode = 'P0002'; end if;
  insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, v_uid, 'deal.stage_changed', jsonb_build_object('deal_id', p_deal_id, 'stage', p_stage));
end $$;

-- 1-Click Atomic Lead Conversion: Lead -> Account + Deal (preserving contact & activity history)
create or replace function public.crm_convert_lead(
  p_org uuid, p_lead_id uuid, p_account_name text, p_deal_title text, p_deal_amount numeric default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_lead public.leads; v_acc uuid; v_deal uuid;
begin
  perform public.crm_member_role(p_org);
  select * into v_lead from public.leads where id = p_lead_id and organization_id = p_org for update;
  if not found then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
  if not public.can_see_lead(p_org, v_lead.assigned_to) then raise exception 'You do not have access to this lead.' using errcode = '42501'; end if;

  if nullif(btrim(coalesce(p_account_name, '')), '') is not null then
    v_acc := public.account_create(p_org, p_account_name);
  end if;
  v_deal := public.deal_create(p_org, coalesce(nullif(btrim(p_deal_title), ''), 'Converted Deal'), coalesce(p_deal_amount, 0), 'INR', 'Qualification', current_date + 30, v_acc, v_lead.contact_id, v_lead.id);
  insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
    values (p_org, p_lead_id, v_uid, 'note', 'Converted lead to Deal' || case when v_acc is not null then ' & Account' else '' end, jsonb_build_object('deal_id', v_deal, 'account_id', v_acc));
  return jsonb_build_object('status', 'ok', 'account_id', v_acc, 'deal_id', v_deal);
end $$;

revoke all on function public.account_create(uuid, text, text, text, text, text),
  public.deal_create(uuid, text, numeric, text, text, date, uuid, uuid, uuid),
  public.deal_set_stage(uuid, uuid, text, text),
  public.crm_convert_lead(uuid, uuid, text, text, numeric) from public, anon;
grant execute on function public.account_create(uuid, text, text, text, text, text),
  public.deal_create(uuid, text, numeric, text, text, date, uuid, uuid, uuid),
  public.deal_set_stage(uuid, uuid, text, text),
  public.crm_convert_lead(uuid, uuid, text, text, numeric) to authenticated;
