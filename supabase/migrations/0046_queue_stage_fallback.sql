-- 0046: Smart stage resolution in lead_queue_log_outcome so Power Calling Queue
-- works seamlessly with ANY organization's published pipeline stages (whether custom
-- "Call Attempt 1/2/3 / Connected" stages or standard "New / Contacted / Qualified / Lost").

create or replace function public.lead_queue_log_outcome(
  p_org uuid,
  p_lead_id uuid,
  p_outcome text,
  p_next_stage text,
  p_notes text default null,
  p_followup_days integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_lead public.leads;
  v_phone text;
  v_new_attempts integer;
  v_new_score integer;
  v_stages text[];
  v_req text := nullif(btrim(coalesce(p_next_stage, '')), '');
  v_stage text;
  v_tag text;
  v_tags text[];
begin
  perform public.crm_member_role(p_org);
  select * into v_lead from public.leads where id = p_lead_id and organization_id = p_org for update;
  if not found then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
  if not public.can_see_lead(p_org, v_lead.assigned_to) then raise exception 'You do not have access to this lead.' using errcode = '42501'; end if;

  -- Load org's published pipeline stages
  select array_agg(x) into v_stages
  from jsonb_array_elements_text(coalesce(public.workspace_live_definition(p_org)->'pipeline'->'stages', '[]'::jsonb)) as x;

  -- 1) Exact case-insensitive match in published pipeline
  if v_req is not null and v_stages is not null then
    select s into v_stage from unnest(v_stages) s where lower(s) = lower(v_req) limit 1;
  end if;

  -- 2) Smart fallback mapping to standard pipeline stages if custom call stage isn't in pipeline
  if v_stage is null and v_req is not null and v_stages is not null then
    if lower(v_req) like 'call attempt%' or lower(v_req) = 'connected' then
      select s into v_stage from unnest(v_stages) s where lower(s) in ('contacted', 'in progress', 'working') limit 1;
    elsif lower(v_req) in ('interested', 'qualified') then
      select s into v_stage from unnest(v_stages) s where lower(s) in ('qualified', 'demo', 'interested') limit 1;
    elsif lower(v_req) in ('not interested', 'lost', 'disqualified') then
      select s into v_stage from unnest(v_stages) s where lower(s) in ('lost', 'closed lost', 'disqualified', 'not interested') limit 1;
    end if;
  end if;

  -- 3) Final fallback: keep current stage
  v_stage := coalesce(v_stage, v_lead.stage);

  -- Record normalized outcome tag (e.g., call-attempt-1, connected, interested, not-interested)
  v_tag := nullif(regexp_replace(lower(coalesce(v_req, p_outcome)), '[^a-z0-9]+', '-', 'g'), '');
  v_tags := coalesce(v_lead.tags, '{}'::text[]);
  if v_tag is not null and not (v_tag = any(v_tags)) then
    v_tags := array_append(v_tags, v_tag);
  end if;

  select phone into v_phone from public.contacts where id = v_lead.contact_id;
  v_new_attempts := v_lead.call_attempts + 1;
  v_new_score := public.lead_compute_score(v_lead.source, coalesce(v_req, v_stage), v_new_attempts);

  update public.leads set
    stage = v_stage,
    call_attempts = v_new_attempts,
    last_called_at = now(),
    lead_score = v_new_score,
    tags = v_tags,
    assigned_to = coalesce(assigned_to, v_uid),
    updated_at = now()
  where id = p_lead_id;

  insert into public.crm_calls (organization_id, lead_id, owner_id, direction, phone_number, duration_sec, outcome, notes, created_by)
    values (p_org, p_lead_id, v_uid, 'outbound', coalesce(nullif(v_phone, ''), 'unknown'), 0,
      case when p_outcome in ('answered','no_answer','voicemail','busy','wrong_number','meeting_booked') then p_outcome else 'answered' end,
      nullif(btrim(coalesce(p_notes, '')), ''), v_uid);

  insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
    values (p_org, p_lead_id, v_uid, 'stage_changed', nullif(btrim(coalesce(p_notes, '')), ''),
      jsonb_build_object('from', v_lead.stage, 'to', v_stage, 'requested_stage', v_req, 'call_attempt', v_new_attempts, 'outcome', p_outcome));

  perform public.crm_emit(p_org, 'blueprint.transitioned', 'lead', p_lead_id,
    jsonb_build_object('from', v_lead.stage, 'to', v_stage, 'requested_stage', v_req, 'call_attempt', v_new_attempts, 'outcome', p_outcome));

  if p_followup_days is not null and p_followup_days >= 0 then
    insert into public.tasks (organization_id, lead_id, title, owner_id, due_date, created_by)
      values (p_org, p_lead_id, 'Follow up (' || coalesce(v_req, v_stage) || ')', coalesce(v_lead.assigned_to, v_uid), current_date + least(p_followup_days, 365), v_uid);
  end if;

  return jsonb_build_object('status', 'ok', 'stage', v_stage, 'call_attempts', v_new_attempts, 'lead_score', v_new_score);
end $$;
