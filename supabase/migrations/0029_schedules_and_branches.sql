-- 0029: Phase 2 — Scheduled & Recurring Workflows with IF/ELSE Branching.
-- Additive migration; all writes are SECURITY DEFINER functions enforcing owner/admin roles.

create table public.scheduled_workflows (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 400),
  schedule_kind text not null check (schedule_kind in ('hourly','daily','weekly','date_field')),
  cron_config jsonb not null default '{}'::jsonb check (jsonb_typeof(cron_config) = 'object' and octet_length(cron_config::text) <= 8000),
  branches jsonb not null default '[]'::jsonb check (jsonb_typeof(branches) = 'array' and octet_length(branches::text) <= 40000),
  enabled boolean not null default false,
  next_run_at timestamptz,
  last_run_at timestamptz,
  last_status text check (last_status in ('succeeded','failed','skipped')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index scheduled_workflows_org_idx on public.scheduled_workflows (organization_id, created_at desc);
create index scheduled_workflows_due_idx on public.scheduled_workflows (next_run_at) where enabled = true;

create table public.scheduled_workflow_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  schedule_id uuid not null,
  status text not null check (status in ('succeeded','failed','skipped')),
  matched_branch text,
  records_affected integer not null default 0,
  summary text check (char_length(summary) <= 500),
  error text check (char_length(error) <= 500),
  ran_at timestamptz not null default now(),
  foreign key (schedule_id, organization_id) references public.scheduled_workflows (id, organization_id) on delete cascade
);
create index scheduled_runs_schedule_idx on public.scheduled_workflow_runs (schedule_id, ran_at desc);

alter table public.scheduled_workflows enable row level security;
alter table public.scheduled_workflow_runs enable row level security;

create policy scheduled_workflows_read on public.scheduled_workflows for select to authenticated using (public.org_role(organization_id) in ('owner','admin'));
create policy scheduled_runs_read on public.scheduled_workflow_runs for select to authenticated using (public.org_role(organization_id) in ('owner','admin'));

revoke all on public.scheduled_workflows, public.scheduled_workflow_runs from anon, authenticated;
grant select on public.scheduled_workflows, public.scheduled_workflow_runs to authenticated;

create or replace function public.schedule_save(
  p_org uuid,
  p_id uuid,
  p_name text,
  p_description text,
  p_schedule_kind text,
  p_cron_config jsonb,
  p_branches jsonb,
  p_enabled boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid := p_id;
  v_next timestamptz;
  v_upd int;
begin
  if v_role not in ('owner','admin') then raise exception 'Only owners and admins can manage scheduled workflows.' using errcode = '42501'; end if;
  if char_length(v_name) not between 1 and 80 then raise exception 'Name the schedule (1-80 characters).' using errcode = '22023'; end if;
  if p_schedule_kind not in ('hourly','daily','weekly','date_field') then raise exception 'Invalid schedule type.' using errcode = '22023'; end if;
  if jsonb_typeof(p_branches) is distinct from 'array' or jsonb_array_length(p_branches) not between 1 and 10 then
    raise exception 'Add between 1 and 10 workflow branches.' using errcode = '22023'; end if;

  v_next := case
    when not coalesce(p_enabled, false) then null
    when p_schedule_kind = 'hourly' then now() + interval '1 hour'
    when p_schedule_kind = 'weekly' then now() + interval '7 days'
    else now() + interval '1 day'
  end;

  if v_id is null then
    if (select count(*) from public.scheduled_workflows where organization_id = p_org) >= 50 then
      raise exception 'An organization can have at most 50 scheduled workflows.' using errcode = '22023'; end if;
    insert into public.scheduled_workflows (organization_id, name, description, schedule_kind, cron_config, branches, enabled, next_run_at, created_by)
      values (p_org, v_name, nullif(btrim(coalesce(p_description, '')), ''), p_schedule_kind, coalesce(p_cron_config, '{}'::jsonb), p_branches, coalesce(p_enabled, false), v_next, v_uid)
      returning id into v_id;
  else
    update public.scheduled_workflows set
      name = v_name,
      description = nullif(btrim(coalesce(p_description, '')), ''),
      schedule_kind = p_schedule_kind,
      cron_config = coalesce(p_cron_config, '{}'::jsonb),
      branches = p_branches,
      enabled = coalesce(p_enabled, false),
      next_run_at = coalesce(v_next, next_run_at),
      updated_at = now()
    where id = v_id and organization_id = p_org;
    get diagnostics v_upd = row_count;
    if v_upd = 0 then raise exception 'Scheduled workflow not found.' using errcode = 'P0002'; end if;
  end if;

  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, v_uid, 'schedule.saved', jsonb_build_object('schedule_id', v_id, 'enabled', coalesce(p_enabled, false)));
  return v_id;
end $$;

create or replace function public.schedule_set_enabled(p_org uuid, p_id uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_role text := public.crm_member_role(p_org);
begin
  if v_role not in ('owner','admin') then raise exception 'Only owners and admins can manage scheduled workflows.' using errcode = '42501'; end if;
  update public.scheduled_workflows set
    enabled = coalesce(p_enabled, false),
    next_run_at = case when coalesce(p_enabled, false) then coalesce(next_run_at, now() + interval '1 hour') else null end,
    updated_at = now()
  where id = p_id and organization_id = p_org;
  if not found then raise exception 'Scheduled workflow not found.' using errcode = 'P0002'; end if;
end $$;

create or replace function public.schedule_delete(p_org uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_role text := public.crm_member_role(p_org);
begin
  if v_role not in ('owner','admin') then raise exception 'Only owners and admins can delete scheduled workflows.' using errcode = '42501'; end if;
  delete from public.scheduled_workflows where id = p_id and organization_id = p_org;
  if not found then raise exception 'Scheduled workflow not found.' using errcode = 'P0002'; end if;
end $$;

revoke all on function public.schedule_save(uuid, uuid, text, text, text, jsonb, jsonb, boolean),
  public.schedule_set_enabled(uuid, uuid, boolean),
  public.schedule_delete(uuid, uuid) from public, anon;
grant execute on function public.schedule_save(uuid, uuid, text, text, text, jsonb, jsonb, boolean),
  public.schedule_set_enabled(uuid, uuid, boolean),
  public.schedule_delete(uuid, uuid) to authenticated;
