-- A lost deal must have an auditable reason. Reopening it clears the stale reason.
create or replace function public.deal_set_stage(
  p_org uuid,
  p_deal_id uuid,
  p_stage text,
  p_lost_reason text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old_stage text;
  v_old_reason text;
  v_lost_reason text := nullif(btrim(coalesce(p_lost_reason, '')), '');
  v_new_reason text;
  v_probability integer;
begin
  perform public.crm_member_role(p_org);

  if p_stage is null or p_stage not in ('Qualification','Discovery','Proposal','Negotiation','Closed Won','Closed Lost') then
    raise exception 'Invalid deal stage.' using errcode = '22023';
  end if;
  if p_stage = 'Closed Lost' and v_lost_reason is null then
    raise exception 'Enter a reason before closing this deal as lost.' using errcode = '22023';
  end if;
  if v_lost_reason is not null and char_length(v_lost_reason) > 300 then
    raise exception 'The lost reason must be 300 characters or fewer.' using errcode = '22023';
  end if;
  v_new_reason := case when p_stage = 'Closed Lost' then v_lost_reason else null end;

  select stage, lost_reason into v_old_stage, v_old_reason
    from public.deals
    where id = p_deal_id and organization_id = p_org
    for update;
  if not found then raise exception 'Deal not found.' using errcode = 'P0002'; end if;

  v_probability := case p_stage
    when 'Qualification' then 20
    when 'Discovery' then 40
    when 'Proposal' then 60
    when 'Negotiation' then 80
    when 'Closed Won' then 100
    else 0
  end;

  if v_old_stage = p_stage and v_old_reason is not distinct from v_new_reason then
    return;
  end if;

  update public.deals
    set stage = p_stage,
        win_probability = v_probability,
        lost_reason = v_new_reason,
        updated_at = now()
    where id = p_deal_id and organization_id = p_org;

  if v_old_stage is distinct from p_stage then
    insert into public.audit_events (organization_id, actor_id, event_name, payload)
      values (p_org, v_uid, 'deal.stage_changed', jsonb_build_object(
        'deal_id', p_deal_id,
        'from', v_old_stage,
        'to', p_stage,
        'lost_reason', v_new_reason
      ));
  else
    insert into public.audit_events (organization_id, actor_id, event_name, payload)
      values (p_org, v_uid, 'deal.loss_reason_updated', jsonb_build_object('deal_id', p_deal_id, 'lost_reason', v_lost_reason));
  end if;
end
$$;

revoke all on function public.deal_set_stage(uuid, uuid, text, text) from public, anon;
grant execute on function public.deal_set_stage(uuid, uuid, text, text) to authenticated;
