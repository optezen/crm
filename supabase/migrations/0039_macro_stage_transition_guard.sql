-- Macro-triggered stage changes must use the same permission and transition
-- checks as a stage change from the pipeline UI.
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
  v_lead public.leads;
  v_did text[] := '{}';
begin
  perform public.crm_member_role(p_org);
  select * into v_lead from public.leads where id = p_lead_id and organization_id = p_org for update;
  if not found then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
  if not public.can_see_lead(p_org, v_lead.assigned_to) then
    raise exception 'You do not have access to this lead.' using errcode = '42501';
  end if;

  if nullif(btrim(coalesce(p_note, '')), '') is not null then
    insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
      values (p_org, p_lead_id, v_uid, 'note', left(btrim(p_note), 2000), jsonb_build_object('macro', p_macro_name));
    v_did := array_append(v_did, 'note');
  end if;

  if nullif(btrim(coalesce(p_task_title, '')), '') is not null then
    insert into public.tasks (organization_id, lead_id, title, owner_id, due_date, created_by)
      values (
        p_org,
        p_lead_id,
        left(btrim(p_task_title), 200),
        coalesce(v_lead.assigned_to, v_uid),
        current_date + greatest(0, least(coalesce(p_task_due_days, 1), 365)),
        v_uid
      );
    v_did := array_append(v_did, 'task');
  end if;

  if nullif(btrim(coalesce(p_new_stage, '')), '') is not null and btrim(p_new_stage) is distinct from v_lead.stage then
    perform public.crm_set_stage(p_org, p_lead_id, btrim(p_new_stage));
    v_did := array_append(v_did, 'stage');
  end if;

  update public.leads set updated_at = now() where id = p_lead_id and organization_id = p_org;
  return jsonb_build_object('status', 'ok', 'macro', p_macro_name, 'actions', to_jsonb(v_did));
end $$;
