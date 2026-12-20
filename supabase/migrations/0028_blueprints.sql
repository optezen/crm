-- 0028: Optezen Process Blueprints (Zoho Blueprint parity + AI-native authoring).
-- Every write is a SECURITY DEFINER function that re-checks membership and role.
-- Published versions are immutable; Work Mode executes transitions atomically via blueprint_execute_transition.

-- ---------- tables ----------
create table public.blueprints (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  module_key text not null check (module_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(module_key) <= 40),
  stage_field text not null default 'stage' check (stage_field ~ '^[a-z][a-z0-9_]{0,39}$'),
  enabled boolean not null default false,
  enabled_at timestamptz,
  published_version integer,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index blueprints_org_idx on public.blueprints (organization_id, created_at desc);
create unique index blueprints_one_active_per_module on public.blueprints (organization_id, module_key) where enabled = true;

create table public.blueprint_versions (
  id uuid primary key default gen_random_uuid(),
  blueprint_id uuid not null,
  organization_id uuid not null,
  version integer not null,
  status text not null check (status in ('draft','published','archived')),
  definition jsonb not null check (jsonb_typeof(definition) = 'object' and octet_length(definition::text) <= 80000),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  published_by uuid,
  published_at timestamptz,
  unique (blueprint_id, version),
  unique (id, blueprint_id),
  foreign key (blueprint_id, organization_id) references public.blueprints (id, organization_id) on delete cascade
);
create unique index blueprint_one_draft on public.blueprint_versions (blueprint_id) where status = 'draft';

create or replace function public.blueprint_protect_versions() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'draft' or not exists (select 1 from public.organizations where id = old.organization_id) then return old; end if;
    raise exception 'Published blueprint versions cannot be deleted.' using errcode = '42501';
  end if;
  if old.status <> 'draft' and (new.definition is distinct from old.definition or new.version <> old.version or new.blueprint_id <> old.blueprint_id
      or new.organization_id <> old.organization_id or old.status = 'archived' or new.status = 'draft') then
    raise exception 'Published blueprint versions are immutable.' using errcode = '42501'; end if;
  if old.status = 'draft' and new.status = 'archived' then raise exception 'A draft cannot be archived.' using errcode = '42501'; end if;
  return new;
end $$;
create trigger blueprint_versions_protect before update or delete on public.blueprint_versions for each row execute function public.blueprint_protect_versions();

create table public.blueprint_layouts (
  blueprint_id uuid primary key references public.blueprints(id) on delete cascade,
  organization_id uuid not null,
  layout jsonb not null default '{}'::jsonb check (jsonb_typeof(layout) = 'object' and octet_length(layout::text) <= 40000),
  updated_at timestamptz not null default now()
);

create table public.blueprint_sla_timers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  blueprint_id uuid not null references public.blueprints(id) on delete cascade,
  record_type text not null check (record_type in ('lead','record')),
  record_id uuid not null,
  state text not null check (char_length(state) between 1 and 80),
  due_at timestamptz not null,
  escalate_role text not null default 'manager' check (escalate_role in ('owner','admin','manager')),
  message text check (char_length(message) <= 300),
  status text not null default 'pending' check (status in ('pending','fired','cancelled')),
  created_at timestamptz not null default now(),
  fired_at timestamptz
);
create index blueprint_sla_due_idx on public.blueprint_sla_timers (due_at) where status = 'pending';
create index blueprint_sla_record_idx on public.blueprint_sla_timers (organization_id, record_id) where status = 'pending';

-- ---------- row level security ----------
alter table public.blueprints enable row level security;
alter table public.blueprint_versions enable row level security;
alter table public.blueprint_layouts enable row level security;
alter table public.blueprint_sla_timers enable row level security;

create policy blueprints_read on public.blueprints for select to authenticated using (public.is_org_member(organization_id));
create policy blueprint_versions_read on public.blueprint_versions for select to authenticated using (
  public.is_org_member(organization_id) and (status <> 'draft' or public.org_role(organization_id) in ('owner','admin')));
create policy blueprint_layouts_read on public.blueprint_layouts for select to authenticated using (public.org_role(organization_id) in ('owner','admin'));
create policy blueprint_sla_read on public.blueprint_sla_timers for select to authenticated using (public.is_org_member(organization_id));

revoke all on public.blueprints, public.blueprint_versions, public.blueprint_layouts, public.blueprint_sla_timers from anon, authenticated;
grant select on public.blueprints, public.blueprint_versions, public.blueprint_layouts, public.blueprint_sla_timers to authenticated;

-- ---------- definition validator ----------
create or replace function public.blueprint_validate(p jsonb) returns void language plpgsql immutable set search_path = '' as $$
declare
  v_states text[] := '{}';
  v_tids text[] := '{}';
  s jsonb; t jsonb; sla jsonb; k text;
begin
  if p is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 80000 then
    raise exception 'Invalid blueprint definition.' using errcode = '22023'; end if;

  if jsonb_typeof(p->'states') is distinct from 'array' or jsonb_array_length(p->'states') not between 2 and 20 then
    raise exception 'A blueprint needs between 2 and 20 states.' using errcode = '22023'; end if;
  for s in select * from jsonb_array_elements(p->'states') loop
    k := case when jsonb_typeof(s) = 'string' then btrim(s #>> '{}') end;
    if k is null or char_length(k) not between 1 and 80 then raise exception 'Every state needs a name (1-80 characters).' using errcode = '22023'; end if;
    if k = any(v_states) then raise exception 'Duplicate state "%".', k using errcode = '22023'; end if;
    v_states := array_append(v_states, k);
  end loop;

  if jsonb_typeof(p->'transitions') is distinct from 'array' or jsonb_array_length(p->'transitions') not between 1 and 60 then
    raise exception 'A blueprint needs between 1 and 60 transitions.' using errcode = '22023'; end if;
  for t in select * from jsonb_array_elements(p->'transitions') loop
    if jsonb_typeof(t) is distinct from 'object' then raise exception 'Invalid transition.' using errcode = '22023'; end if;
    k := t->>'id';
    if k is null or k !~ '^[a-z0-9_-]{1,40}$' then raise exception 'Every transition needs a valid id.' using errcode = '22023'; end if;
    if k = any(v_tids) then raise exception 'Duplicate transition id "%".', k using errcode = '22023'; end if;
    v_tids := array_append(v_tids, k);
    if jsonb_typeof(t->'name') is distinct from 'string' or char_length(btrim(t->>'name')) not between 1 and 60 then
      raise exception 'Transition "%" needs a name (1-60 characters).', k using errcode = '22023'; end if;
    if not coalesce((t->>'common')::boolean, false) then
      if coalesce(t->>'from', '') <> all(v_states) then raise exception 'Transition "%" has an unknown source state.', t->>'name' using errcode = '22023'; end if;
    end if;
    if coalesce(t->>'to', '') <> all(v_states) then raise exception 'Transition "%" has an unknown target state.', t->>'name' using errcode = '22023'; end if;
    if not coalesce((t->>'common')::boolean, false) and t->>'from' = t->>'to' then
      raise exception 'Transition "%" cannot start and end in the same state.', t->>'name' using errcode = '22023'; end if;
  end loop;

  if p ? 'slas' then
    if jsonb_typeof(p->'slas') is distinct from 'array' or jsonb_array_length(p->'slas') > 20 then
      raise exception 'Invalid SLA rules.' using errcode = '22023'; end if;
    for sla in select * from jsonb_array_elements(p->'slas') loop
      if coalesce(sla->>'state', '') <> all(v_states) then raise exception 'SLA refers to an unknown state.' using errcode = '22023'; end if;
      if jsonb_typeof(sla->'hours') is distinct from 'number' or (sla->>'hours')::numeric < 1 or (sla->>'hours')::numeric > 720 then
        raise exception 'SLA hours must be between 1 and 720.' using errcode = '22023'; end if;
    end loop;
  end if;
end $$;

-- ---------- management RPCs (owners/admins) ----------
create or replace function public.blueprint_save_draft(
  p_org uuid, p_blueprint uuid, p_name text, p_module_key text, p_stage_field text, p_definition jsonb, p_layout jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_name text := btrim(coalesce(p_name, ''));
  v_mod text := btrim(coalesce(p_module_key, 'leads'));
  v_field text := btrim(coalesce(p_stage_field, 'stage'));
  v_id uuid := p_blueprint;
  v_upd int;
begin
  if v_role not in ('owner','admin') then raise exception 'Only owners and admins can manage blueprints.' using errcode = '42501'; end if;
  if char_length(v_name) not between 1 and 80 then raise exception 'Name the blueprint (1-80 characters).' using errcode = '22023'; end if;
  perform public.blueprint_validate(p_definition);
  perform pg_advisory_xact_lock(hashtext('blueprint:' || p_org::text));
  if v_id is null then
    if (select count(*) from public.blueprints where organization_id = p_org) >= 25 then
      raise exception 'An organization can have at most 25 blueprints.' using errcode = '22023'; end if;
    insert into public.blueprints (organization_id, name, module_key, stage_field, created_by)
      values (p_org, v_name, v_mod, v_field, v_uid) returning id into v_id;
  else
    update public.blueprints set name = v_name, module_key = v_mod, stage_field = v_field, updated_at = now()
      where id = v_id and organization_id = p_org;
    get diagnostics v_upd = row_count;
    if v_upd = 0 then raise exception 'Blueprint not found.' using errcode = 'P0002'; end if;
  end if;
  update public.blueprint_versions set definition = p_definition, created_by = v_uid, created_at = now()
    where blueprint_id = v_id and status = 'draft';
  get diagnostics v_upd = row_count;
  if v_upd = 0 then
    insert into public.blueprint_versions (blueprint_id, organization_id, version, status, definition, created_by)
      values (v_id, p_org, (select coalesce(max(version), 0) + 1 from public.blueprint_versions where blueprint_id = v_id), 'draft', p_definition, v_uid);
  end if;
  insert into public.blueprint_layouts (blueprint_id, organization_id, layout, updated_at)
    values (v_id, p_org, coalesce(p_layout, '{}'::jsonb), now())
    on conflict (blueprint_id) do update set layout = excluded.layout, updated_at = now();
  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, v_uid, 'blueprint.draft_saved', jsonb_build_object('blueprint_id', v_id));
  return v_id;
end $$;

create or replace function public.blueprint_publish(p_org uuid, p_blueprint uuid, p_enable boolean default true)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  b public.blueprints;
  v public.blueprint_versions;
begin
  if v_role not in ('owner','admin') then raise exception 'Only owners and admins can publish blueprints.' using errcode = '42501'; end if;
  select * into b from public.blueprints where id = p_blueprint and organization_id = p_org for update;
  if not found then raise exception 'Blueprint not found.' using errcode = 'P0002'; end if;
  select * into v from public.blueprint_versions where blueprint_id = p_blueprint and status = 'draft';
  if not found then raise exception 'There is no draft to publish.' using errcode = '22023'; end if;
  perform public.blueprint_validate(v.definition);

  if coalesce(p_enable, false) then
    update public.blueprints set enabled = false, updated_at = now()
      where organization_id = p_org and module_key = b.module_key and id <> b.id and enabled = true;
  end if;

  update public.blueprint_versions set status = 'archived' where blueprint_id = p_blueprint and status = 'published';
  update public.blueprint_versions set status = 'published', published_by = v_uid, published_at = now() where id = v.id;
  update public.blueprints set published_version = v.version, updated_at = now(), enabled = coalesce(p_enable, false),
    enabled_at = case when coalesce(p_enable, false) then now() else enabled_at end where id = p_blueprint;
  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, v_uid, 'blueprint.published', jsonb_build_object('blueprint_id', p_blueprint, 'version', v.version, 'enabled', coalesce(p_enable, false)));
  return v.version;
end $$;

create or replace function public.blueprint_set_enabled(p_org uuid, p_blueprint uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text := public.crm_member_role(p_org); b public.blueprints;
begin
  if v_role not in ('owner','admin') then raise exception 'Only owners and admins can manage blueprints.' using errcode = '42501'; end if;
  select * into b from public.blueprints where id = p_blueprint and organization_id = p_org for update;
  if not found then raise exception 'Blueprint not found.' using errcode = 'P0002'; end if;
  if p_enabled and b.published_version is null then raise exception 'Publish the blueprint before enabling it.' using errcode = '22023'; end if;
  if p_enabled then
    update public.blueprints set enabled = false, updated_at = now()
      where organization_id = p_org and module_key = b.module_key and id <> b.id and enabled = true;
  end if;
  update public.blueprints set enabled = p_enabled, enabled_at = case when p_enabled then now() else enabled_at end, updated_at = now() where id = p_blueprint;
  if not p_enabled then
    update public.blueprint_sla_timers set status = 'cancelled' where blueprint_id = p_blueprint and status = 'pending';
  end if;
  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, v_uid, case when p_enabled then 'blueprint.enabled' else 'blueprint.disabled' end, jsonb_build_object('blueprint_id', p_blueprint));
end $$;

-- ---------- transactional transition executor (Work Mode) ----------
create or replace function public.blueprint_execute_transition(
  p_org uuid, p_blueprint uuid, p_record_id uuid, p_transition_id text, p_input jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  b public.blueprints;
  v public.blueprint_versions;
  tr jsonb;
  v_lead public.leads;
  v_rec public.records;
  v_cur_state text;
  v_to_state text;
  v_roles text[];
  v_note text;
  v_fields jsonb := coalesce(p_input->'fields', '{}'::jsonb);
  v_checks jsonb := coalesce(p_input->'checklist', '[]'::jsonb);
  v_req_field text;
  v_chk_item text;
  v_sla jsonb;
  v_task jsonb;
  v_notify jsonb;
  v_target_user uuid;
  v_new_data jsonb;
begin
  select * into b from public.blueprints where id = p_blueprint and organization_id = p_org and enabled = true;
  if not found then raise exception 'Active blueprint not found.' using errcode = 'P0002'; end if;
  select * into v from public.blueprint_versions where blueprint_id = b.id and version = b.published_version and status = 'published';
  if not found then raise exception 'Published blueprint version not found.' using errcode = 'P0002'; end if;

  select t into tr from jsonb_array_elements(v.definition->'transitions') t where t->>'id' = p_transition_id limit 1;
  if tr is null then raise exception 'Transition not found.' using errcode = 'P0002'; end if;

  -- Load record & check current state
  if b.module_key = 'leads' then
    select * into v_lead from public.leads where id = p_record_id and organization_id = p_org for update;
    if not found then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
    if not public.can_see_lead(p_org, v_lead.assigned_to) then raise exception 'You do not have access to this lead.' using errcode = '42501'; end if;
    v_cur_state := v_lead.stage;
  else
    select * into v_rec from public.records where id = p_record_id and organization_id = p_org and object_key = b.module_key for update;
    if not found then raise exception 'Record not found.' using errcode = 'P0002'; end if;
    v_cur_state := v_rec.data->>b.stage_field;
  end if;

  v_to_state := tr->>'to';
  if not coalesce((tr->>'common')::boolean, false) and v_cur_state is distinct from (tr->>'from') then
    raise exception 'This transition is only available from "%".', tr->>'from' using errcode = '22023'; end if;

  -- BEFORE: role & owner checks
  if tr ? 'before' and jsonb_typeof(tr->'before'->'roles') = 'array' and jsonb_array_length(tr->'before'->'roles') > 0 then
    v_roles := array(select jsonb_array_elements_text(tr->'before'->'roles'));
    if v_role <> all(v_roles) then raise exception 'Your role (%) cannot run "%".', v_role, tr->>'name' using errcode = '42501'; end if;
  end if;
  if coalesce((tr#>'{before,only_owner}')::boolean, false) and b.module_key = 'leads' and v_lead.assigned_to is distinct from v_uid and v_role not in ('owner','admin') then
    raise exception 'Only the assigned owner can run "%".', tr->>'name' using errcode = '42501'; end if;

  -- DURING: mandatory fields, checklist, note
  if tr ? 'during' then
    if jsonb_typeof(tr->'during'->'mandatory_fields') = 'array' then
      for v_req_field in select jsonb_array_elements_text(tr->'during'->'mandatory_fields') loop
        if b.module_key = 'leads' then
          if v_req_field = 'summary' and coalesce(nullif(btrim(v_fields->>'summary'), ''), nullif(btrim(v_lead.summary), '')) is null then
            raise exception 'Summary is required for "%".', tr->>'name' using errcode = '22023'; end if;
          if v_req_field = 'assigned_to' and coalesce(nullif(btrim(v_fields->>'assigned_to'), ''), v_lead.assigned_to::text) is null then
            raise exception 'Assignee is required for "%".', tr->>'name' using errcode = '22023'; end if;
        else
          if coalesce(nullif(btrim(v_fields->>v_req_field), ''), nullif(btrim(v_rec.data->>v_req_field), '')) is null then
            raise exception 'Field "%" is required for "%".', v_req_field, tr->>'name' using errcode = '22023'; end if;
        end if;
      end loop;
    end if;

    if coalesce((tr#>'{during,require_note}')::boolean, false) then
      v_note := nullif(btrim(coalesce(p_input->>'note', '')), '');
      if v_note is null then raise exception 'A note is required to complete "%".', tr->>'name' using errcode = '22023'; end if;
    else
      v_note := nullif(btrim(coalesce(p_input->>'note', '')), '');
    end if;

    if jsonb_typeof(tr->'during'->'checklist') = 'array' then
      for v_chk_item in select jsonb_array_elements_text(tr->'during'->'checklist') loop
        if not (v_checks @> to_jsonb(v_chk_item)) then
          raise exception 'Please complete checklist item: "%".', v_chk_item using errcode = '22023'; end if;
      end loop;
    end if;
  end if;

  -- APPLY STATE + DURING FIELD UPDATES
  if b.module_key = 'leads' then
    update public.leads set
      stage = v_to_state,
      summary = coalesce(nullif(btrim(v_fields->>'summary'), ''), summary),
      assigned_to = coalesce(nullif(btrim(v_fields->>'assigned_to'), '')::uuid, assigned_to),
      updated_at = now()
    where id = p_record_id;

    insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
      values (p_org, p_record_id, v_uid, 'stage_changed', v_note,
        jsonb_build_object('from', v_cur_state, 'to', v_to_state, 'blueprint_id', b.id, 'transition_id', p_transition_id, 'transition_name', tr->>'name'));
    perform public.crm_emit(p_org, 'blueprint.transitioned', 'lead', p_record_id,
      jsonb_build_object('blueprint_id', b.id, 'transition_id', p_transition_id, 'from', v_cur_state, 'to', v_to_state));
  else
    v_new_data := v_rec.data || v_fields || jsonb_build_object(b.stage_field, v_to_state);
    update public.records set data = v_new_data, search_text = public.record_search_text(v_new_data), updated_by = v_uid, updated_at = now()
      where id = p_record_id;
    perform public.crm_emit(p_org, 'blueprint.transitioned', 'record', p_record_id,
      jsonb_build_object('blueprint_id', b.id, 'object', b.module_key, 'transition_id', p_transition_id, 'from', v_cur_state, 'to', v_to_state));
  end if;

  -- AFTER: create follow-up task / notify
  if tr ? 'after' then
    v_task := tr->'after'->'create_task';
    if b.module_key = 'leads' and jsonb_typeof(v_task) = 'object' and nullif(btrim(v_task->>'title'), '') is not null then
      v_target_user := coalesce(v_lead.assigned_to, v_uid);
      insert into public.tasks (organization_id, lead_id, title, owner_id, due_date, created_by)
        values (p_org, p_record_id, left(btrim(v_task->>'title'), 200), v_target_user, current_date + greatest(0, least(coalesce((v_task->>'due_in_days')::int, 1), 365)), v_uid);
    end if;
    v_notify := tr->'after'->'notify';
    if jsonb_typeof(v_notify) = 'object' and nullif(btrim(v_notify->>'title'), '') is not null then
      v_target_user := coalesce(v_lead.assigned_to, v_uid);
      insert into public.notifications (organization_id, user_id, title, body, link)
        values (p_org, v_target_user, left(btrim(v_notify->>'title'), 120), left(coalesce(v_notify->>'body', ''), 500),
          case when b.module_key = 'leads' then '/work/leads/' || p_record_id else '/work/' || b.module_key end);
    end if;
  end if;

  -- SLA TIMERS: cancel previous pending timers for this record, schedule new one if target state has an SLA
  update public.blueprint_sla_timers set status = 'cancelled'
    where organization_id = p_org and record_id = p_record_id and status = 'pending';
  if v.definition ? 'slas' then
    select s into v_sla from jsonb_array_elements(v.definition->'slas') s where s->>'state' = v_to_state limit 1;
    if v_sla is not null then
      insert into public.blueprint_sla_timers (organization_id, blueprint_id, record_type, record_id, state, due_at, escalate_role, message)
        values (p_org, b.id, case when b.module_key = 'leads' then 'lead' else 'record' end, p_record_id, v_to_state,
          now() + make_interval(hours => (v_sla->>'hours')::int), coalesce(v_sla->>'escalate_role', 'manager'), v_sla->>'message');
    end if;
  end if;

  return jsonb_build_object('status', 'ok', 'from', v_cur_state, 'to', v_to_state, 'transition', tr->>'name');
end $$;

-- ---------- privileges ----------
revoke all on function public.blueprint_protect_versions(), public.blueprint_validate(jsonb) from public, anon, authenticated;
revoke all on function public.blueprint_save_draft(uuid, uuid, text, text, text, jsonb, jsonb),
  public.blueprint_publish(uuid, uuid, boolean),
  public.blueprint_set_enabled(uuid, uuid, boolean),
  public.blueprint_execute_transition(uuid, uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.blueprint_save_draft(uuid, uuid, text, text, text, jsonb, jsonb),
  public.blueprint_publish(uuid, uuid, boolean),
  public.blueprint_set_enabled(uuid, uuid, boolean),
  public.blueprint_execute_transition(uuid, uuid, uuid, text, jsonb) to authenticated;
