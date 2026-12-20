-- 0030: Phase 3 — 1-Click Macros & Sales Cadences (Multi-Step Sequences).
-- Additive migration; all writes are SECURITY DEFINER functions enforcing org membership and role.

create table public.crm_macros (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text check (char_length(description) <= 240),
  actions jsonb not null default '[]'::jsonb check (jsonb_typeof(actions) = 'array' and octet_length(actions::text) <= 20000),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index crm_macros_org_idx on public.crm_macros (organization_id, created_at desc);

create table public.sales_cadences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 400),
  stop_on_stage_change boolean not null default true,
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array' and octet_length(steps::text) <= 40000),
  enabled boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index sales_cadences_org_idx on public.sales_cadences (organization_id, created_at desc);

create table public.cadence_enrollments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  cadence_id uuid not null,
  lead_id uuid not null references public.leads(id) on delete cascade,
  current_step integer not null default 0,
  status text not null default 'active' check (status in ('active','completed','stopped')),
  next_step_at timestamptz not null default now(),
  enrolled_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (cadence_id, organization_id) references public.sales_cadences (id, organization_id) on delete cascade
);
create index cadence_enrollments_due_idx on public.cadence_enrollments (next_step_at) where status = 'active';
create unique index cadence_one_active_per_lead on public.cadence_enrollments (cadence_id, lead_id) where status = 'active';

alter table public.crm_macros enable row level security;
alter table public.sales_cadences enable row level security;
alter table public.cadence_enrollments enable row level security;

create policy crm_macros_read on public.crm_macros for select to authenticated using (public.is_org_member(organization_id));
create policy sales_cadences_read on public.sales_cadences for select to authenticated using (public.is_org_member(organization_id));
create policy cadence_enrollments_read on public.cadence_enrollments for select to authenticated using (public.is_org_member(organization_id));

revoke all on public.crm_macros, public.sales_cadences, public.cadence_enrollments from anon, authenticated;
grant select on public.crm_macros, public.sales_cadences, public.cadence_enrollments to authenticated;

-- Execute a 1-click macro on a lead (note + task + optional stage change) atomically
create or replace function public.crm_run_macro(
  p_org uuid,
  p_lead_id uuid,
  p_macro_name text,
  p_note text default null,
  p_task_title text default null,
  p_task_due_days integer default 1,
  p_new_stage text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_lead public.leads;
  v_owner uuid;
  v_did text[] := '{}';
begin
  select * into v_lead from public.leads where id = p_lead_id and organization_id = p_org for update;
  if not found then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
  if not public.can_see_lead(p_org, v_lead.assigned_to) then raise exception 'You do not have access to this lead.' using errcode = '42501'; end if;

  if nullif(btrim(coalesce(p_note, '')), '') is not null then
    insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
      values (p_org, p_lead_id, v_uid, 'note', left(btrim(p_note), 2000), jsonb_build_object('macro', p_macro_name));
    v_did := array_append(v_did, 'note');
  end if;

  if nullif(btrim(coalesce(p_task_title, '')), '') is not null then
    v_owner := coalesce(v_lead.assigned_to, v_uid);
    insert into public.tasks (organization_id, lead_id, title, owner_id, due_date, created_by)
      values (p_org, p_lead_id, left(btrim(p_task_title), 200), v_owner, current_date + greatest(0, least(coalesce(p_task_due_days, 1), 365)), v_uid);
    v_did := array_append(v_did, 'task');
  end if;

  if nullif(btrim(coalesce(p_new_stage, '')), '') is not null and p_new_stage is distinct from v_lead.stage then
    update public.leads set stage = btrim(p_new_stage), updated_at = now() where id = p_lead_id;
    insert into public.lead_activities (organization_id, lead_id, actor_id, kind, meta)
      values (p_org, p_lead_id, v_uid, 'stage_changed', jsonb_build_object('from', v_lead.stage, 'to', btrim(p_new_stage), 'macro', p_macro_name));
    v_did := array_append(v_did, 'stage');
  end if;

  update public.leads set updated_at = now() where id = p_lead_id;
  return jsonb_build_object('status', 'ok', 'macro', p_macro_name, 'actions', to_jsonb(v_did));
end $$;

-- Save a Sales Cadence (owners/admins)
create or replace function public.cadence_save(
  p_org uuid,
  p_id uuid,
  p_name text,
  p_description text,
  p_stop_on_stage_change boolean,
  p_steps jsonb,
  p_enabled boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid := p_id;
  v_upd int;
begin
  if v_role not in ('owner','admin') then raise exception 'Only owners and admins can manage sales cadences.' using errcode = '42501'; end if;
  if char_length(v_name) not between 1 and 80 then raise exception 'Name the cadence (1-80 characters).' using errcode = '22023'; end if;
  if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) not between 1 and 20 then
    raise exception 'Add between 1 and 20 cadence steps.' using errcode = '22023'; end if;

  if v_id is null then
    insert into public.sales_cadences (organization_id, name, description, stop_on_stage_change, steps, enabled, created_by)
      values (p_org, v_name, nullif(btrim(coalesce(p_description, '')), ''), coalesce(p_stop_on_stage_change, true), p_steps, coalesce(p_enabled, false), v_uid)
      returning id into v_id;
  else
    update public.sales_cadences set
      name = v_name,
      description = nullif(btrim(coalesce(p_description, '')), ''),
      stop_on_stage_change = coalesce(p_stop_on_stage_change, true),
      steps = p_steps,
      enabled = coalesce(p_enabled, false),
      updated_at = now()
    where id = v_id and organization_id = p_org;
    get diagnostics v_upd = row_count;
    if v_upd = 0 then raise exception 'Cadence not found.' using errcode = 'P0002'; end if;
  end if;

  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, v_uid, 'cadence.saved', jsonb_build_object('cadence_id', v_id, 'enabled', coalesce(p_enabled, false)));
  return v_id;
end $$;

revoke all on function public.crm_run_macro(uuid, uuid, text, text, text, integer, text),
  public.cadence_save(uuid, uuid, text, text, boolean, jsonb, boolean) from public, anon;
grant execute on function public.crm_run_macro(uuid, uuid, text, text, text, integer, text),
  public.cadence_save(uuid, uuid, text, text, boolean, jsonb, boolean) to authenticated;
