-- Keep lead stage transitions inside the active workspace pipeline and make
-- lead conversion safe to repeat (including concurrent retries).

create or replace function public.crm_guard_lead_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stages jsonb;
begin
  select definition->'pipeline'->'stages'
    into v_stages
    from public.workspace_configuration_versions
    where organization_id = new.organization_id
      and status = 'published'
    order by revision desc
    limit 1;

  if v_stages is null or jsonb_typeof(v_stages) <> 'array' or not (v_stages ? new.stage) then
    raise exception 'Stage "%" is not in the published lead pipeline.', new.stage
      using errcode = '22023';
  end if;

  return new;
end $$;

revoke all on function public.crm_guard_lead_stage() from public, anon, authenticated;

drop trigger if exists leads_stage_in_published_pipeline on public.leads;

create trigger leads_stage_in_published_pipeline
  before insert or update of organization_id, stage on public.leads
  for each row execute function public.crm_guard_lead_stage();

create or replace function public.crm_convert_lead(
  p_org uuid, p_lead_id uuid, p_account_name text, p_deal_title text, p_deal_amount numeric default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_lead public.leads;
  v_acc uuid;
  v_deal uuid;
begin
  perform public.crm_member_role(p_org);
  select * into v_lead
    from public.leads
    where id = p_lead_id and organization_id = p_org
    for update;
  if not found then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
  if not public.can_see_lead(p_org, v_lead.assigned_to) then
    raise exception 'You do not have access to this lead.' using errcode = '42501';
  end if;

  -- The lead row lock serializes retries. Return the original result rather
  -- than creating another account/deal when a client retries after a timeout.
  select d.id, d.account_id into v_deal, v_acc
    from public.deals d
    where d.organization_id = p_org and d.lead_id = p_lead_id
    order by d.created_at
    limit 1;
  if found then
    return jsonb_build_object('status', 'already_converted', 'account_id', v_acc, 'deal_id', v_deal);
  end if;

  if nullif(btrim(coalesce(p_account_name, '')), '') is not null then
    v_acc := public.account_create(p_org, p_account_name);
  end if;
  v_deal := public.deal_create(
    p_org,
    coalesce(nullif(btrim(p_deal_title), ''), 'Converted Deal'),
    coalesce(p_deal_amount, 0),
    'INR',
    'Qualification',
    current_date + 30,
    v_acc,
    v_lead.contact_id,
    v_lead.id
  );
  insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
    values (
      p_org,
      p_lead_id,
      v_uid,
      'note',
      'Converted lead to Deal' || case when v_acc is not null then ' & Account' else '' end,
      jsonb_build_object('deal_id', v_deal, 'account_id', v_acc)
    );
  return jsonb_build_object('status', 'ok', 'account_id', v_acc, 'deal_id', v_deal);
end $$;
