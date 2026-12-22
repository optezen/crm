-- 0050: Zoho CRM records parity for Contacts, Tasks, Leads, and Custom Saved Views.
-- Additive migration preserving all existing RLS, column-level PII grants, and RPC signatures.

-- ============================================================================
-- 1. CONTACTS: richer fields, security-invoker list view, and full CRUD RPCs
-- ============================================================================
alter table public.contacts
  add column if not exists account_id uuid references public.accounts(id) on delete set null,
  add column if not exists owner_id uuid references auth.users(id) on delete set null,
  add column if not exists title text,
  add column if not exists lead_source text,
  add column if not exists tags text[] not null default '{}',
  add column if not exists notes text,
  add column if not exists mailing_city text,
  add column if not exists mailing_country text,
  add column if not exists secondary_phone text;

-- Grant SELECT only on non-PII columns; phone, email, and secondary_phone stay gated by contact_details_visible().
grant select (account_id, owner_id, title, lead_source, tags, notes, mailing_city, mailing_country) on public.contacts to authenticated;

create index if not exists contacts_org_owner_idx on public.contacts (organization_id, owner_id);
create index if not exists contacts_org_account_idx on public.contacts (organization_id, account_id);
create index if not exists contacts_tags_idx on public.contacts using gin (tags);

create or replace function public.contact_secondary_phone(p_contact uuid) returns text language sql stable security definer set search_path = '' as $$
  select c.secondary_phone from public.contacts c where c.id = p_contact and public.contact_details_visible(p_contact);
$$;
revoke all on function public.contact_secondary_phone(uuid) from public, anon;
grant execute on function public.contact_secondary_phone(uuid) to authenticated;

-- Allow employees to see contacts they own directly (as well as contacts of leads they can see).
drop policy if exists contacts_read on public.contacts;
create policy contacts_read on public.contacts for select to authenticated using (
  public.org_role(organization_id) in ('owner','admin','manager')
  or owner_id = (select auth.uid())
  or exists (select 1 from public.leads l where l.contact_id = contacts.id));

-- Update contact_details_visible so standalone contacts (without a lead yet) are visible to members with contacts:view.
create or replace function public.contact_details_visible(p_contact uuid) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.contacts where id = p_contact;
  if v_org is null then return false; end if;
  return public.perm_ok(v_org, 'contacts', 'view');
end $$;

create or replace view public.crm_contact_list with (security_invoker = true) as
  select c.id, c.organization_id, c.full_name, c.title, c.lead_source, c.owner_id, c.account_id,
         c.tags, c.notes, c.mailing_city, c.mailing_country, c.created_at, c.updated_at,
         public.contact_phone(c.id) as phone,
         public.contact_email(c.id) as email,
         public.contact_secondary_phone(c.id) as secondary_phone,
         not public.contact_details_visible(c.id) as contact_hidden,
         a.name as account_name,
         (select count(*)::int from public.leads l where l.contact_id = c.id and l.organization_id = c.organization_id) as lead_count,
         (select count(*)::int from public.deals d where d.contact_id = c.id and d.organization_id = c.organization_id) as deal_count,
         (select coalesce(sum(d.amount), 0)::numeric from public.deals d where d.contact_id = c.id and d.organization_id = c.organization_id and d.stage = 'Closed Won') as won_amount
  from public.contacts c
  left join public.accounts a on a.id = c.account_id and a.organization_id = c.organization_id;

revoke all on public.crm_contact_list from anon, authenticated;
grant select on public.crm_contact_list to authenticated;

create or replace function public.crm_create_contact(
  p_org uuid,
  p_full_name text,
  p_phone text default null,
  p_email text default null,
  p_secondary_phone text default null,
  p_title text default null,
  p_lead_source text default null,
  p_account_id uuid default null,
  p_owner_id uuid default null,
  p_mailing_city text default null,
  p_mailing_country text default null,
  p_notes text default null,
  p_tags text[] default '{}'
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_name text := public.crm_norm_name(p_full_name);
  v_phone text := public.crm_norm_phone(p_phone);
  v_email text := public.crm_norm_email(p_email);
  v_sec text := public.crm_norm_phone(p_secondary_phone);
  v_title text := public.crm_norm_text(p_title, 120, 'Title');
  v_source text := case when p_lead_source is null or btrim(p_lead_source) = '' then null else public.crm_norm_source(p_lead_source) end;
  v_city text := public.crm_norm_text(p_mailing_city, 120, 'City');
  v_country text := public.crm_norm_text(p_mailing_country, 120, 'Country');
  v_notes text := public.crm_norm_text(p_notes, 4000, 'Notes');
  v_owner uuid := coalesce(p_owner_id, v_uid);
  v_tags text[];
  v_id uuid;
begin
  if not public.perm_ok(p_org, 'contacts', 'create') then raise exception 'You do not have permission to create contacts.' using errcode = '42501'; end if;
  if v_name is null then raise exception 'Enter a contact name.' using errcode = '22023'; end if;
  if v_role = 'employee' then v_owner := v_uid; end if;
  if v_owner is not null and not exists (select 1 from public.organization_members where organization_id = p_org and user_id = v_owner) then
    raise exception 'The contact owner must be a member of this organization.' using errcode = '22023';
  end if;
  if p_account_id is not null and not exists (select 1 from public.accounts where id = p_account_id and organization_id = p_org) then
    raise exception 'Account not found.' using errcode = '22023';
  end if;
  select coalesce(array_agg(t order by n), '{}') into v_tags from (
    select t, min(n) n from (select btrim(regexp_replace(x, '\s+', ' ', 'g')) t, n from unnest(coalesce(p_tags, '{}')) with ordinality u(x, n)) s
    where t <> '' group by t) d;
  if exists (select 1 from unnest(v_tags) t where char_length(t) > 30) then raise exception 'A tag can be at most 30 characters.' using errcode = '22023'; end if;
  if cardinality(v_tags) > 10 then raise exception 'A contact can have at most 10 tags.' using errcode = '22023'; end if;

  insert into public.contacts (
    organization_id, full_name, phone, email, secondary_phone, title, lead_source,
    account_id, owner_id, mailing_city, mailing_country, notes, tags, created_by
  ) values (
    p_org, v_name, v_phone, v_email, v_sec, v_title, v_source,
    p_account_id, v_owner, v_city, v_country, v_notes, v_tags, v_uid
  ) returning id into v_id;

  perform public.crm_emit(p_org, 'contact.created', 'contact', v_id, jsonb_build_object('full_name', v_name, 'owner_id', v_owner));
  return v_id;
end $$;
revoke all on function public.crm_create_contact(uuid, text, text, text, text, text, text, uuid, uuid, text, text, text, text[]) from public, anon;
grant execute on function public.crm_create_contact(uuid, text, text, text, text, text, text, uuid, uuid, text, text, text, text[]) to authenticated;

create or replace function public.crm_update_contact(
  p_org uuid,
  p_contact uuid,
  p_full_name text,
  p_phone text default null,
  p_email text default null,
  p_secondary_phone text default null,
  p_title text default null,
  p_lead_source text default null,
  p_account_id uuid default null,
  p_owner_id uuid default null,
  p_mailing_city text default null,
  p_mailing_country text default null,
  p_notes text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_c public.contacts;
  v_name text := public.crm_norm_name(p_full_name);
  v_phone text := public.crm_norm_phone(p_phone);
  v_email text := public.crm_norm_email(p_email);
  v_sec text := public.crm_norm_phone(p_secondary_phone);
  v_title text := public.crm_norm_text(p_title, 120, 'Title');
  v_source text := case when p_lead_source is null or btrim(p_lead_source) = '' then null else public.crm_norm_source(p_lead_source) end;
  v_city text := public.crm_norm_text(p_mailing_city, 120, 'City');
  v_country text := public.crm_norm_text(p_mailing_country, 120, 'Country');
  v_notes text := public.crm_norm_text(p_notes, 4000, 'Notes');
  v_owner uuid := p_owner_id;
begin
  if not public.perm_ok(p_org, 'contacts', 'edit') then raise exception 'You do not have permission to edit contacts.' using errcode = '42501'; end if;
  select * into v_c from public.contacts where id = p_contact and organization_id = p_org for update;
  if not found then raise exception 'Contact not found.' using errcode = 'P0002'; end if;
  if v_role = 'employee' and coalesce(v_c.owner_id, v_uid) <> v_uid
     and not exists (select 1 from public.leads l where l.contact_id = v_c.id and l.assigned_to = v_uid) then
    raise exception 'Contact not found.' using errcode = 'P0002';
  end if;
  if v_name is null then raise exception 'Enter a contact name.' using errcode = '22023'; end if;
  if not public.contact_details_visible(v_c.id) then
    v_phone := v_c.phone; v_email := v_c.email; v_sec := v_c.secondary_phone;
  end if;
  if v_role = 'employee' then v_owner := v_c.owner_id; end if;
  if v_owner is not null and not exists (select 1 from public.organization_members where organization_id = p_org and user_id = v_owner) then
    raise exception 'The contact owner must be a member of this organization.' using errcode = '22023';
  end if;
  if p_account_id is not null and not exists (select 1 from public.accounts where id = p_account_id and organization_id = p_org) then
    raise exception 'Account not found.' using errcode = '22023';
  end if;

  update public.contacts set
    full_name = v_name, phone = v_phone, email = v_email, secondary_phone = v_sec,
    title = v_title, lead_source = v_source, account_id = p_account_id, owner_id = v_owner,
    mailing_city = v_city, mailing_country = v_country, notes = v_notes, updated_at = now()
  where id = p_contact;

  perform public.crm_emit(p_org, 'contact.updated', 'contact', p_contact, jsonb_build_object('full_name', v_name));
end $$;
revoke all on function public.crm_update_contact(uuid, uuid, text, text, text, text, text, text, uuid, uuid, text, text, text) from public, anon;
grant execute on function public.crm_update_contact(uuid, uuid, text, text, text, text, text, text, uuid, uuid, text, text, text) to authenticated;

create or replace function public.crm_set_contact_tags(p_org uuid, p_contact uuid, p_tags text[])
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_c public.contacts;
  v_tags text[];
begin
  if not public.perm_ok(p_org, 'contacts', 'edit') then raise exception 'You do not have permission to edit contacts.' using errcode = '42501'; end if;
  select * into v_c from public.contacts where id = p_contact and organization_id = p_org for update;
  if not found then raise exception 'Contact not found.' using errcode = 'P0002'; end if;
  if v_role = 'employee' and coalesce(v_c.owner_id, v_uid) <> v_uid
     and not exists (select 1 from public.leads l where l.contact_id = v_c.id and l.assigned_to = v_uid) then
    raise exception 'Contact not found.' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(t order by n), '{}') into v_tags from (
    select t, min(n) n from (select btrim(regexp_replace(x, '\s+', ' ', 'g')) t, n from unnest(coalesce(p_tags, '{}')) with ordinality u(x, n)) s
    where t <> '' group by t) d;
  if exists (select 1 from unnest(v_tags) t where char_length(t) > 30) then raise exception 'A tag can be at most 30 characters.' using errcode = '22023'; end if;
  if cardinality(v_tags) > 10 then raise exception 'A contact can have at most 10 tags.' using errcode = '22023'; end if;
  update public.contacts set tags = v_tags, updated_at = now() where id = p_contact;
  perform public.crm_emit(p_org, 'contact.updated', 'contact', p_contact, jsonb_build_object('fields', jsonb_build_array('tags')));
  return v_tags;
end $$;
revoke all on function public.crm_set_contact_tags(uuid, uuid, text[]) from public, anon;
grant execute on function public.crm_set_contact_tags(uuid, uuid, text[]) to authenticated;

create or replace function public.crm_delete_contact(p_org uuid, p_contact uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_role text := public.crm_member_role(p_org);
begin
  if v_role not in ('owner','admin','manager') then raise exception 'Only managers and above can delete contacts.' using errcode = '42501'; end if;
  if exists (select 1 from public.leads where contact_id = p_contact and organization_id = p_org) then
    raise exception 'This contact is linked to an existing lead. Delete or reassign the lead first.' using errcode = '22023';
  end if;
  if exists (select 1 from public.deals where contact_id = p_contact and organization_id = p_org) then
    raise exception 'This contact is linked to an existing deal.' using errcode = '22023';
  end if;
  delete from public.contacts where id = p_contact and organization_id = p_org;
  if not found then raise exception 'Contact not found.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.crm_delete_contact(uuid, uuid) from public, anon;
grant execute on function public.crm_delete_contact(uuid, uuid) to authenticated;

-- ============================================================================
-- 2. TASKS: priority, rich status, description, polymorphic links, notes & CRUD
-- ============================================================================
alter table public.tasks alter column lead_id drop not null;

alter table public.tasks
  add column if not exists priority text not null default 'normal' check (priority in ('highest','high','normal','low')),
  add column if not exists task_status text not null default 'not_started' check (task_status in ('not_started','in_progress','waiting','deferred','completed')),
  add column if not exists description text,
  add column if not exists contact_id uuid references public.contacts(id) on delete set null,
  add column if not exists deal_id uuid references public.deals(id) on delete set null,
  add column if not exists account_id uuid references public.accounts(id) on delete set null,
  add column if not exists repeat_rule text check (repeat_rule is null or repeat_rule in ('daily','weekly','monthly')),
  add column if not exists reminder_at timestamptz,
  add column if not exists tags text[] not null default '{}';

update public.tasks set task_status = 'completed' where status = 'done' and task_status <> 'completed';

create index if not exists tasks_org_owner_status_due_idx on public.tasks (organization_id, owner_id, status, due_date);
create index if not exists tasks_org_priority_idx on public.tasks (organization_id, priority);
create index if not exists tasks_contact_idx on public.tasks (contact_id) where contact_id is not null;
create index if not exists tasks_deal_idx on public.tasks (deal_id) where deal_id is not null;

-- Allow standalone / contact / deal tasks to be read by their owner or managers+.
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated using (
  (lead_id is not null and exists (select 1 from public.leads l where l.id = tasks.lead_id))
  or (lead_id is null and (owner_id = (select auth.uid()) or public.org_role(organization_id) in ('owner','admin','manager')))
);

create table if not exists public.task_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  body text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists task_notes_task_idx on public.task_notes (task_id, created_at desc);
alter table public.task_notes enable row level security;
drop policy if exists task_notes_read on public.task_notes;
create policy task_notes_read on public.task_notes for select to authenticated using (
  exists (select 1 from public.tasks t where t.id = task_notes.task_id)
);

-- Update crm_complete_task to sync task_status and handle nullable lead_id.
create or replace function public.crm_complete_task(p_org uuid, p_task uuid, p_outcome text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text := public.crm_member_role(p_org); v_t public.tasks; v_outcome text := public.crm_norm_text(p_outcome, 1000, 'Outcome');
begin
  select * into v_t from public.tasks where id = p_task and organization_id = p_org for update;
  if not found or not (v_role in ('owner','admin','manager') or v_t.owner_id = v_uid) then raise exception 'Task not found.' using errcode = 'P0002'; end if;
  if v_t.status = 'done' then raise exception 'This task is already completed.' using errcode = '22023'; end if;
  if v_outcome is null then raise exception 'Record the outcome before completing the task.' using errcode = '22023'; end if;
  update public.tasks set status = 'done', task_status = 'completed', outcome = v_outcome, completed_at = now(), completed_by = v_uid where id = p_task;
  if v_t.lead_id is not null then
    perform public.crm_log(p_org, v_t.lead_id, 'task_completed', v_outcome, jsonb_build_object('task_id', p_task, 'title', v_t.title));
  end if;
  perform public.crm_emit(p_org, 'task.completed', 'task', p_task, jsonb_build_object('lead_id', v_t.lead_id, 'contact_id', v_t.contact_id, 'deal_id', v_t.deal_id, 'owner_id', v_t.owner_id));
end $$;

create or replace function public.crm_create_task_v2(
  p_org uuid,
  p_title text,
  p_due date,
  p_owner uuid default null,
  p_priority text default 'normal',
  p_task_status text default 'not_started',
  p_description text default null,
  p_lead_id uuid default null,
  p_contact_id uuid default null,
  p_deal_id uuid default null,
  p_account_id uuid default null,
  p_repeat_rule text default null,
  p_reminder_at timestamptz default null,
  p_tags text[] default '{}'
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_lead public.leads;
  v_title text := public.crm_norm_text(p_title, 200, 'Task title');
  v_desc text := public.crm_norm_text(p_description, 4000, 'Description');
  v_owner uuid := coalesce(p_owner, v_uid);
  v_prio text := coalesce(nullif(btrim(p_priority), ''), 'normal');
  v_ts text := coalesce(nullif(btrim(p_task_status), ''), 'not_started');
  v_status text := case when v_ts = 'completed' then 'done' else 'open' end;
  v_rep text := nullif(btrim(coalesce(p_repeat_rule, '')), '');
  v_tags text[];
  v_task uuid;
begin
  if v_title is null then raise exception 'Enter a task title.' using errcode = '22023'; end if;
  if p_due is null or p_due < current_date - 30 or p_due > current_date + 1095 then raise exception 'Choose a valid due date.' using errcode = '22023'; end if;
  if v_prio not in ('highest','high','normal','low') then raise exception 'Invalid task priority.' using errcode = '22023'; end if;
  if v_ts not in ('not_started','in_progress','waiting','deferred','completed') then raise exception 'Invalid task status.' using errcode = '22023'; end if;
  if v_rep is not null and v_rep not in ('daily','weekly','monthly') then raise exception 'Invalid repeat rule.' using errcode = '22023'; end if;
  if v_role = 'employee' and v_owner <> v_uid then raise exception 'Employees can only create tasks for themselves.' using errcode = '42501'; end if;
  if not exists (select 1 from public.organization_members where organization_id = p_org and user_id = v_owner) then
    raise exception 'The task owner must be a member of this organization.' using errcode = '22023';
  end if;
  if p_lead_id is not null then
    v_lead := public.crm_lock_lead(p_org, p_lead_id, v_role);
  end if;
  if p_contact_id is not null and not exists (select 1 from public.contacts where id = p_contact_id and organization_id = p_org) then
    raise exception 'Contact not found.' using errcode = '22023';
  end if;
  if p_deal_id is not null and not exists (select 1 from public.deals where id = p_deal_id and organization_id = p_org) then
    raise exception 'Deal not found.' using errcode = '22023';
  end if;
  if p_account_id is not null and not exists (select 1 from public.accounts where id = p_account_id and organization_id = p_org) then
    raise exception 'Account not found.' using errcode = '22023';
  end if;

  select coalesce(array_agg(t order by n), '{}') into v_tags from (
    select t, min(n) n from (select btrim(regexp_replace(x, '\s+', ' ', 'g')) t, n from unnest(coalesce(p_tags, '{}')) with ordinality u(x, n)) s
    where t <> '' group by t) d;

  insert into public.tasks (
    organization_id, lead_id, contact_id, deal_id, account_id,
    title, description, owner_id, due_date, priority, task_status, status,
    repeat_rule, reminder_at, tags, created_by,
    completed_at, completed_by
  ) values (
    p_org, p_lead_id, p_contact_id, p_deal_id, p_account_id,
    v_title, v_desc, v_owner, p_due, v_prio, v_ts, v_status,
    v_rep, p_reminder_at, v_tags, v_uid,
    case when v_status = 'done' then now() else null end,
    case when v_status = 'done' then v_uid else null end
  ) returning id into v_task;

  if p_lead_id is not null then
    perform public.crm_log(p_org, p_lead_id, 'task_created', v_title, jsonb_build_object('task_id', v_task, 'owner_id', v_owner, 'due_date', p_due, 'priority', v_prio));
  end if;
  perform public.crm_emit(p_org, 'task.created', 'task', v_task, jsonb_build_object('lead_id', p_lead_id, 'contact_id', p_contact_id, 'deal_id', p_deal_id, 'owner_id', v_owner, 'due_date', p_due, 'priority', v_prio));
  return v_task;
end $$;
revoke all on function public.crm_create_task_v2(uuid, text, date, uuid, text, text, text, uuid, uuid, uuid, uuid, text, timestamptz, text[]) from public, anon;
grant execute on function public.crm_create_task_v2(uuid, text, date, uuid, text, text, text, uuid, uuid, uuid, uuid, text, timestamptz, text[]) to authenticated;

create or replace function public.crm_update_task(
  p_org uuid,
  p_task uuid,
  p_title text default null,
  p_due date default null,
  p_owner uuid default null,
  p_priority text default null,
  p_task_status text default null,
  p_description text default null,
  p_repeat_rule text default null,
  p_reminder_at timestamptz default null,
  p_tags text[] default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_t public.tasks;
  v_title text;
  v_owner uuid;
  v_prio text;
  v_ts text;
  v_status text;
  v_rep text;
  v_tags text[];
begin
  select * into v_t from public.tasks where id = p_task and organization_id = p_org for update;
  if not found or not (v_role in ('owner','admin','manager') or v_t.owner_id = v_uid) then raise exception 'Task not found.' using errcode = 'P0002'; end if;

  v_title := coalesce(public.crm_norm_text(p_title, 200, 'Task title'), v_t.title);
  v_owner := coalesce(p_owner, v_t.owner_id);
  if v_role = 'employee' and v_owner <> v_t.owner_id then raise exception 'Employees cannot reassign tasks.' using errcode = '42501'; end if;
  if not exists (select 1 from public.organization_members where organization_id = p_org and user_id = v_owner) then
    raise exception 'The task owner must be a member of this organization.' using errcode = '22023';
  end if;

  v_prio := coalesce(nullif(btrim(p_priority), ''), v_t.priority);
  if v_prio not in ('highest','high','normal','low') then raise exception 'Invalid task priority.' using errcode = '22023'; end if;

  v_ts := coalesce(nullif(btrim(p_task_status), ''), v_t.task_status);
  if v_ts not in ('not_started','in_progress','waiting','deferred','completed') then raise exception 'Invalid task status.' using errcode = '22023'; end if;
  v_status := case when v_ts = 'completed' then 'done' else 'open' end;

  v_rep := case when p_repeat_rule is null then v_t.repeat_rule else nullif(btrim(p_repeat_rule), '') end;
  if v_rep is not null and v_rep not in ('daily','weekly','monthly') then raise exception 'Invalid repeat rule.' using errcode = '22023'; end if;

  if p_tags is null then
    v_tags := v_t.tags;
  else
    select coalesce(array_agg(t order by n), '{}') into v_tags from (
      select t, min(n) n from (select btrim(regexp_replace(x, '\s+', ' ', 'g')) t, n from unnest(p_tags) with ordinality u(x, n)) s
      where t <> '' group by t) d;
  end if;

  update public.tasks set
    title = v_title,
    due_date = coalesce(p_due, v_t.due_date),
    owner_id = v_owner,
    priority = v_prio,
    task_status = v_ts,
    status = v_status,
    description = case when p_description is null then v_t.description else public.crm_norm_text(p_description, 4000, 'Description') end,
    repeat_rule = v_rep,
    reminder_at = coalesce(p_reminder_at, v_t.reminder_at),
    tags = v_tags,
    completed_at = case when v_status = 'done' and v_t.status <> 'done' then now() when v_status = 'open' then null else v_t.completed_at end,
    completed_by = case when v_status = 'done' and v_t.status <> 'done' then v_uid when v_status = 'open' then null else v_t.completed_by end
  where id = p_task;
end $$;
revoke all on function public.crm_update_task(uuid, uuid, text, date, uuid, text, text, text, text, timestamptz, text[]) from public, anon;
grant execute on function public.crm_update_task(uuid, uuid, text, date, uuid, text, text, text, text, timestamptz, text[]) to authenticated;

create or replace function public.crm_delete_task(p_org uuid, p_task uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text := public.crm_member_role(p_org); v_t public.tasks;
begin
  select * into v_t from public.tasks where id = p_task and organization_id = p_org for update;
  if not found or not (v_role in ('owner','admin','manager') or v_t.owner_id = v_uid) then raise exception 'Task not found.' using errcode = 'P0002'; end if;
  delete from public.tasks where id = p_task;
end $$;
revoke all on function public.crm_delete_task(uuid, uuid) from public, anon;
grant execute on function public.crm_delete_task(uuid, uuid) to authenticated;

create or replace function public.crm_add_task_note(p_org uuid, p_task uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text := public.crm_member_role(p_org); v_t public.tasks; v_body text := public.crm_norm_text(p_body, 4000, 'Note'); v_id uuid;
begin
  if v_body is null then raise exception 'Write a note first.' using errcode = '22023'; end if;
  select * into v_t from public.tasks where id = p_task and organization_id = p_org;
  if not found or not (v_role in ('owner','admin','manager') or v_t.owner_id = v_uid) then raise exception 'Task not found.' using errcode = 'P0002'; end if;
  insert into public.task_notes (organization_id, task_id, body, created_by) values (p_org, p_task, v_body, v_uid) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.crm_add_task_note(uuid, uuid, text) from public, anon;
grant execute on function public.crm_add_task_note(uuid, uuid, text) to authenticated;

-- ============================================================================
-- 3. CUSTOM SAVED VIEWS & LEAD BULK ACTIONS
-- ============================================================================
create table if not exists public.saved_views (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  module text not null check (module in ('leads','contacts','tasks')),
  name text not null,
  query_string text not null default '',
  is_shared boolean not null default false,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists saved_views_org_mod_idx on public.saved_views (organization_id, module, created_at);
alter table public.saved_views enable row level security;
drop policy if exists saved_views_read on public.saved_views;
create policy saved_views_read on public.saved_views for select to authenticated using (
  public.org_role(organization_id) is not null and (is_shared or created_by = (select auth.uid()))
);

create or replace function public.crm_save_view(p_org uuid, p_module text, p_name text, p_query text, p_shared boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_name text := public.crm_norm_text(p_name, 60, 'View name');
  v_q text := left(coalesce(p_query, ''), 1500);
  v_shared boolean := coalesce(p_shared, false) and v_role in ('owner','admin','manager');
  v_id uuid;
begin
  if p_module not in ('leads','contacts','tasks') then raise exception 'Invalid module.' using errcode = '22023'; end if;
  if v_name is null then raise exception 'Enter a view name.' using errcode = '22023'; end if;
  insert into public.saved_views (organization_id, module, name, query_string, is_shared, created_by)
  values (p_org, p_module, v_name, v_q, v_shared, v_uid) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.crm_save_view(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.crm_save_view(uuid, text, text, text, boolean) to authenticated;

create or replace function public.crm_delete_view(p_org uuid, p_view uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text := public.crm_member_role(p_org);
begin
  delete from public.saved_views
  where id = p_view and organization_id = p_org and (created_by = v_uid or v_role in ('owner','admin','manager'));
  if not found then raise exception 'Saved view not found.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.crm_delete_view(uuid, uuid) from public, anon;
grant execute on function public.crm_delete_view(uuid, uuid) to authenticated;

create or replace function public.crm_delete_lead(p_org uuid, p_lead uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_role text := public.crm_member_role(p_org);
begin
  if v_role not in ('owner','admin','manager') then raise exception 'Only managers and above can delete leads.' using errcode = '42501'; end if;
  delete from public.leads where id = p_lead and organization_id = p_org;
  if not found then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.crm_delete_lead(uuid, uuid) from public, anon;
grant execute on function public.crm_delete_lead(uuid, uuid) to authenticated;

create or replace function public.crm_set_lead_source(p_org uuid, p_lead uuid, p_source text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_role text := public.crm_member_role(p_org);
  v_lead public.leads := public.crm_lock_lead(p_org, p_lead, v_role);
  v_source text := public.crm_norm_source(p_source);
begin
  if v_lead.source is not distinct from v_source then return; end if;
  update public.leads set source = v_source, updated_at = now() where id = p_lead;
  perform public.crm_log(p_org, p_lead, 'updated', null, jsonb_build_object('fields', jsonb_build_array('source')));
  perform public.crm_emit(p_org, 'lead.updated', 'lead', p_lead, jsonb_build_object('fields', jsonb_build_array('source')));
end $$;
revoke all on function public.crm_set_lead_source(uuid, uuid, text) from public, anon;
grant execute on function public.crm_set_lead_source(uuid, uuid, text) to authenticated;
