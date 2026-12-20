-- 0044: High-Volume Sales Engine (for 4-5 reps managing 6,000-7,000+ leads)
-- 1. Smart Lead Scoring, call attempt counter, last_called_at, tags on public.leads
-- 2. Power Calling Queue RPC (lead_queue_next + lead_queue_log_outcome)
-- 3. Bridge blueprint.transitioned into automation_scope so delayed workflows fire on Blueprint transitions

alter table public.leads
  add column if not exists lead_score integer not null default 50 check (lead_score between 0 and 100),
  add column if not exists call_attempts integer not null default 0 check (call_attempts >= 0),
  add column if not exists last_called_at timestamptz,
  add column if not exists tags text[] not null default '{}';

create index if not exists leads_queue_priority_idx
  on public.leads (organization_id, lead_score desc, call_attempts asc, created_at asc);

-- Deterministic, transparent lead score (0-100) based on source intent + recency + engagement
create or replace function public.lead_compute_score(p_source text, p_stage text, p_attempts integer)
returns integer language sql immutable set search_path = '' as $$
  select greatest(0, least(100,
    50
    + case lower(coalesce(p_source, ''))
        when 'referral' then 25
        when 'walk_in' then 20
        when 'website' then 15
        when 'meta_ads' then 10
        when 'whatsapp' then 15
        else 5
      end
    + case
        when lower(coalesce(p_stage, '')) like '%connected%' or lower(coalesce(p_stage, '')) like '%interested%' or lower(coalesce(p_stage, '')) like '%qualified%' then 20
        when lower(coalesce(p_stage, '')) like '%lost%' or lower(coalesce(p_stage, '')) like '%not interested%' then -45
        else 0
      end
    - least(coalesce(p_attempts, 0) * 5, 25)
  ));
$$;

-- Backfill scores for existing leads
update public.leads set lead_score = public.lead_compute_score(source, stage, call_attempts) where lead_score = 50;

-- Bridge blueprint.transitioned into automation_scope (treats it as 'lead' scope)
create or replace function public.automation_scope(p_event text) returns text language sql immutable set search_path = '' as $$
  select case
    when p_event like 'lead.%' or p_event = 'blueprint.transitioned' then 'lead'
    when p_event like 'task.%' then 'task'
    when p_event like 'record.%' then 'record'
    when p_event like 'appointment.%' then 'appointment'
    when p_event like 'inventory.%' then 'inventory'
    when p_event like 'invoice.%' or p_event like 'credit_note.%' then 'invoice'
    when p_event like 'payment.%' then 'payment'
    else 'none'
  end;
$$;

-- Power Calling Queue: returns the next highest-priority leads for the calling rep
create or replace function public.lead_queue_next(p_org uuid, p_stage text default null, p_limit integer default 25)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_rows jsonb;
begin
  perform public.crm_member_role(p_org);
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
    select l.id, c.full_name, c.phone, c.email, l.stage, l.source, l.summary, l.assigned_to,
           l.lead_score, l.call_attempts, l.last_called_at, l.tags, l.created_at
    from public.leads l
    join public.contacts c on c.id = l.contact_id
    where l.organization_id = p_org
      and public.can_see_lead(p_org, l.assigned_to)
      and lower(l.stage) not in ('won', 'lost', 'closed won', 'closed lost', 'not interested')
      and (p_stage is null or lower(l.stage) = lower(p_stage))
    order by l.lead_score desc, l.call_attempts asc, l.last_called_at nulls first, l.created_at asc
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  ) t;
  return v_rows;
end $$;

-- 1-Click Power Dialer Outcome: logs call, increments attempt, updates stage & score, emits blueprint.transitioned, optionally creates follow-up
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
  v_stage text;
begin
  perform public.crm_member_role(p_org);
  select * into v_lead from public.leads where id = p_lead_id and organization_id = p_org for update;
  if not found then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
  if not public.can_see_lead(p_org, v_lead.assigned_to) then raise exception 'You do not have access to this lead.' using errcode = '42501'; end if;

  select phone into v_phone from public.contacts where id = v_lead.contact_id;
  v_new_attempts := v_lead.call_attempts + 1;
  v_stage := coalesce(nullif(btrim(p_next_stage), ''), v_lead.stage);
  v_new_score := public.lead_compute_score(v_lead.source, v_stage, v_new_attempts);

  update public.leads set
    stage = v_stage,
    call_attempts = v_new_attempts,
    last_called_at = now(),
    lead_score = v_new_score,
    assigned_to = coalesce(assigned_to, v_uid),
    updated_at = now()
  where id = p_lead_id;

  insert into public.crm_calls (organization_id, lead_id, owner_id, direction, phone_number, duration_sec, outcome, notes, created_by)
    values (p_org, p_lead_id, v_uid, 'outbound', coalesce(nullif(v_phone, ''), 'unknown'), 0,
      case when p_outcome in ('answered','no_answer','voicemail','busy','wrong_number','meeting_booked') then p_outcome else 'answered' end,
      nullif(btrim(coalesce(p_notes, '')), ''), v_uid);

  insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
    values (p_org, p_lead_id, v_uid, 'stage_changed', nullif(btrim(coalesce(p_notes, '')), ''),
      jsonb_build_object('from', v_lead.stage, 'to', v_stage, 'call_attempt', v_new_attempts, 'outcome', p_outcome));

  perform public.crm_emit(p_org, 'blueprint.transitioned', 'lead', p_lead_id,
    jsonb_build_object('from', v_lead.stage, 'to', v_stage, 'call_attempt', v_new_attempts, 'outcome', p_outcome));

  if p_followup_days is not null and p_followup_days >= 0 then
    insert into public.tasks (organization_id, lead_id, title, owner_id, due_date, created_by)
      values (p_org, p_lead_id, 'Follow up (' || v_stage || ')', coalesce(v_lead.assigned_to, v_uid), current_date + least(p_followup_days, 365), v_uid);
  end if;

  return jsonb_build_object('status', 'ok', 'stage', v_stage, 'call_attempts', v_new_attempts, 'lead_score', v_new_score);
end $$;

revoke all on function public.lead_compute_score(text, text, integer) from public, anon, authenticated;
revoke all on function public.lead_queue_next(uuid, text, integer),
  public.lead_queue_log_outcome(uuid, uuid, text, text, text, integer) from public, anon;
grant execute on function public.lead_queue_next(uuid, text, integer),
  public.lead_queue_log_outcome(uuid, uuid, text, text, text, integer) to authenticated;
