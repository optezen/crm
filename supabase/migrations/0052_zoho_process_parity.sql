-- 0052: Zoho CRM Workflow Rules parity — allow lead.updated, lead.stage_changed,
-- contact.created, contact.updated, deal.created, deal.updated in automation_validate.

create or replace function public.automation_scope(p_event text) returns text language sql immutable set search_path = '' as $$
  select case
    when p_event like 'lead.%' or p_event = 'blueprint.transitioned' then 'lead'
    when p_event like 'task.%' then 'task'
    when p_event like 'record.%' then 'record'
    when p_event like 'appointment.%' then 'appointment'
    when p_event like 'inventory.%' then 'inventory'
    when p_event like 'invoice.%' or p_event like 'credit_note.%' then 'invoice'
    when p_event like 'payment.%' then 'payment'
    when p_event like 'contact.%' or p_event like 'deal.%' then 'lead'
    else 'none'
  end;
$$;

create or replace function public.automation_validate(p jsonb) returns void language plpgsql immutable set search_path = '' as $$
declare
  v_event text; v_scope text; c jsonb; a jsonb; t text; v_idx int := 0; r text;
  v_events text[] := array[
    'record.created','record.updated',
    'lead.created','lead.updated','lead.stage_changed','lead.assigned','blueprint.transitioned',
    'contact.created','contact.updated',
    'deal.created','deal.updated',
    'task.created','task.completed',
    'appointment.created','appointment.rescheduled','appointment.cancelled','appointment.completed',
    'inventory.low_stock','inventory.stock_received','inventory.stock_adjusted','inventory.stock_consumed','inventory.stock_transferred',
    'invoice.created','invoice.issued','invoice.paid',
    'payment.received','payment.refunded','credit_note.issued'
  ];
begin
  if p is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 30000 or not public.automation_keys_ok(p, array['trigger','match','actions']) then
    raise exception 'The automation definition is invalid.' using errcode = '22023'; end if;
  if not public.automation_keys_ok(p->'trigger', array['event','object']) or jsonb_typeof(p->'trigger'->'event') is distinct from 'string' or (p->'trigger'->>'event') <> all(v_events) then
    raise exception 'Choose a trigger.' using errcode = '22023'; end if;
  v_event := p->'trigger'->>'event'; v_scope := public.automation_scope(v_event);
  if p->'trigger' ? 'object' and (v_scope <> 'record' or jsonb_typeof(p->'trigger'->'object') is distinct from 'string' or p->'trigger'->>'object' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p->'trigger'->>'object') > 40) then
    raise exception 'Only record triggers can be limited to a module.' using errcode = '22023'; end if;
  if p ? 'match' then
    if not public.automation_keys_ok(p->'match', array['op','conditions']) or coalesce(p->'match'->>'op', 'and') not in ('and','or')
       or jsonb_typeof(coalesce(p->'match'->'conditions', '[]'::jsonb)) is distinct from 'array' or jsonb_array_length(coalesce(p->'match'->'conditions', '[]'::jsonb)) > 20 then
      raise exception 'The conditions are invalid (at most 20, combined with and/or).' using errcode = '22023'; end if;
    for c in select * from jsonb_array_elements(coalesce(p->'match'->'conditions', '[]'::jsonb)) loop
      if not public.automation_keys_ok(c, array['field','op','value']) or jsonb_typeof(c->'field') is distinct from 'string' or not public.automation_path_ok(c->>'field', v_scope) then
        raise exception 'A condition refers to a field that this trigger does not provide.' using errcode = '22023'; end if;
      if jsonb_typeof(c->'op') is distinct from 'string' or c->>'op' not in ('eq','neq','contains','empty','not_empty','gt','lt','before','after') then
        raise exception 'A condition has an unknown comparison.' using errcode = '22023'; end if;
      if c->>'op' in ('empty','not_empty') then
        if c ? 'value' then raise exception 'Empty / not empty conditions take no value.' using errcode = '22023'; end if;
      else
        if coalesce(jsonb_typeof(c->'value'), '') not in ('string','number','boolean') or char_length(c->'value' #>> '{}') > 200 then
          raise exception 'Every condition needs a value of up to 200 characters.' using errcode = '22023'; end if;
        if c->>'op' in ('gt','lt') and public.automation_num(c->'value' #>> '{}') is null then raise exception 'Greater / less than needs a number.' using errcode = '22023'; end if;
        if c->>'op' in ('before','after') and public.automation_date(c->'value' #>> '{}') is null then raise exception 'Before / after needs a date (YYYY-MM-DD) or "today".' using errcode = '22023'; end if;
      end if;
    end loop;
  end if;
  if jsonb_typeof(p->'actions') is distinct from 'array' or jsonb_array_length(p->'actions') not between 1 and 10 then
    raise exception 'Add between 1 and 10 actions.' using errcode = '22023'; end if;
  for a in select * from jsonb_array_elements(p->'actions') loop
    v_idx := v_idx + 1; t := case when jsonb_typeof(a) = 'object' and jsonb_typeof(a->'type') = 'string' then a->>'type' end;
    if t is null then raise exception 'Action % is invalid.', v_idx using errcode = '22023'; end if;
    case t
      when 'update_record' then
        if v_scope <> 'record' or not public.automation_keys_ok(a, array['type','field','value']) or coalesce(a->>'field', '') !~ '^[a-z][a-z0-9_]{0,39}$'
           or coalesce(jsonb_typeof(a->'value'), '') not in ('string','number','boolean') or char_length(a->'value' #>> '{}') > 1000 then
          raise exception 'Action %: update a field of the triggering record (record triggers only).', v_idx using errcode = '22023'; end if;
      when 'assign_lead' then
        if v_scope not in ('lead','task') or not public.automation_keys_ok(a, array['type','user_id']) or coalesce(a->>'user_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          raise exception 'Action %: choose the team member to assign (lead or task triggers only).', v_idx using errcode = '22023'; end if;
      when 'assign_round_robin' then
        if v_scope not in ('lead','task') or not public.automation_keys_ok(a, array['type','roles','only_if_unassigned'])
           or (a ? 'only_if_unassigned' and jsonb_typeof(a->'only_if_unassigned') is distinct from 'boolean')
           or (a ? 'roles' and (jsonb_typeof(a->'roles') is distinct from 'array' or jsonb_array_length(a->'roles') not between 1 and 3
                or exists (select 1 from jsonb_array_elements(a->'roles') x where jsonb_typeof(x) is distinct from 'string' or (x #>> '{}') not in ('employee','manager','admin')))) then
          raise exception 'Action %: round-robin needs roles from employee, manager, admin (lead or task triggers only).', v_idx using errcode = '22023'; end if;
      when 'create_task' then
        if v_scope not in ('lead','task') or not public.automation_keys_ok(a, array['type','title','due_in_days','owner'])
           or jsonb_typeof(a->'title') is distinct from 'string' or char_length(btrim(a->>'title')) not between 1 and 200
           or jsonb_typeof(a->'due_in_days') is distinct from 'number' or (a->>'due_in_days') !~ '^[0-9]{1,3}$' or (a->>'due_in_days')::int > 365
           or coalesce(a->>'owner', '') !~ '^(lead_assignee|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$' then
          raise exception 'Action %: a task needs a title, a deadline of 0-365 days and an owner (lead or task triggers only).', v_idx using errcode = '22023'; end if;
      when 'update_task_status' then
        if v_scope <> 'task' or not public.automation_keys_ok(a, array['type','status','outcome']) or coalesce(a->>'status', '') not in ('done','open')
           or (a->>'status' = 'done' and (jsonb_typeof(a->'outcome') is distinct from 'string' or char_length(btrim(a->>'outcome')) not between 1 and 1000))
           or (a->>'status' = 'open' and a ? 'outcome') then
          raise exception 'Action %: update the triggering task (task triggers only); completing needs an outcome.', v_idx using errcode = '22023'; end if;
      when 'notify' then
        r := a->>'recipient';
        if not public.automation_keys_ok(a, array['type','recipient','title','body']) or coalesce(r, '') !~ '^(lead_assignee|task_owner|event_actor|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
           or (r = 'lead_assignee' and v_scope not in ('lead','task')) or (r = 'task_owner' and v_scope <> 'task')
           or jsonb_typeof(a->'title') is distinct from 'string' or char_length(btrim(a->>'title')) not between 1 and 120
           or (a ? 'body' and (jsonb_typeof(a->'body') is distinct from 'string' or char_length(a->>'body') > 500)) then
          raise exception 'Action %: choose who to notify and write a title.', v_idx using errcode = '22023'; end if;
      when 'wait' then
        if not public.automation_keys_ok(a, array['type','minutes','until_field']) or (a ? 'minutes') = (a ? 'until_field')
           or (a ? 'minutes' and (jsonb_typeof(a->'minutes') is distinct from 'number' or (a->>'minutes') !~ '^[0-9]{1,6}$' or (a->>'minutes')::int not between 1 and 525600))
           or (a ? 'until_field' and (jsonb_typeof(a->'until_field') is distinct from 'string' or not public.automation_path_ok(a->>'until_field', v_scope))) then
          raise exception 'Action %: wait for 1 to 525600 minutes, or until a date field.', v_idx using errcode = '22023'; end if;
      when 'request_integration' then
        if not public.automation_keys_ok(a, array['type','channel','message','to']) or coalesce(a->>'channel', '') not in ('whatsapp','sms','email','webhook')
           or jsonb_typeof(a->'message') is distinct from 'string' or char_length(btrim(a->>'message')) not between 1 and 1000
           or (a ? 'to' and (a->>'to' is distinct from 'lead_contact' or v_scope not in ('lead','task')))
           or (a->>'channel' in ('whatsapp','sms','email') and not (a ? 'to')) then
          raise exception 'Action %: an external message needs a channel, a message and (for whatsapp/sms/email) the lead contact as recipient.', v_idx using errcode = '22023'; end if;
      else raise exception 'Action % has an unknown type.', v_idx using errcode = '22023';
    end case;
  end loop;
end $$;
