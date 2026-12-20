-- Keep every account/deal relationship inside its owning organization.
-- The composite keys make this invariant hold for every writer, including
-- SECURITY DEFINER RPCs and future integrations.

alter table public.accounts
  add constraint accounts_owner_same_org_fk
  foreign key (organization_id, owner_id)
  references public.organization_members (organization_id, user_id)
  on delete set null (owner_id);

alter table public.deals
  drop constraint if exists deals_account_id_fkey,
  drop constraint if exists deals_contact_id_fkey,
  drop constraint if exists deals_lead_id_fkey;

alter table public.deals
  add constraint deals_account_same_org_fk
    foreign key (account_id, organization_id)
    references public.accounts (id, organization_id)
    on delete set null (account_id),
  add constraint deals_contact_same_org_fk
    foreign key (contact_id, organization_id)
    references public.contacts (id, organization_id)
    on delete set null (contact_id),
  add constraint deals_lead_same_org_fk
    foreign key (lead_id, organization_id)
    references public.leads (id, organization_id)
    on delete set null (lead_id),
  add constraint deals_owner_same_org_fk
    foreign key (organization_id, owner_id)
    references public.organization_members (organization_id, user_id)
    on delete set null (owner_id);

create index accounts_owner_org_idx on public.accounts (organization_id, owner_id) where owner_id is not null;
create index deals_account_org_idx on public.deals (organization_id, account_id) where account_id is not null;
create index deals_contact_org_idx on public.deals (organization_id, contact_id) where contact_id is not null;
create index deals_lead_org_idx on public.deals (organization_id, lead_id) where lead_id is not null;
create index deals_owner_org_idx on public.deals (organization_id, owner_id) where owner_id is not null;

create or replace function public.deal_create(
  p_org uuid,
  p_title text,
  p_amount numeric default 0,
  p_currency text default 'INR',
  p_stage text default 'Qualification',
  p_expected_close_date date default null,
  p_account_id uuid default null,
  p_contact_id uuid default null,
  p_lead_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_prob integer;
  v_lead public.leads;
begin
  perform public.crm_member_role(p_org);

  if char_length(v_title) not between 1 and 140 then
    raise exception 'Deal title is required.' using errcode = '22023';
  end if;
  if p_stage not in ('Qualification','Discovery','Proposal','Negotiation','Closed Won','Closed Lost') then
    raise exception 'Invalid deal stage.' using errcode = '22023';
  end if;

  if p_lead_id is not null then
    select * into v_lead
      from public.leads
      where id = p_lead_id and organization_id = p_org;
    if not found then raise exception 'Deal lead not found.' using errcode = 'P0002'; end if;
    if not public.can_see_lead(p_org, v_lead.assigned_to) then
      raise exception 'You do not have access to this lead.' using errcode = '42501';
    end if;
    if p_contact_id is not null and p_contact_id <> v_lead.contact_id then
      raise exception 'Deal contact must match the linked lead.' using errcode = '22023';
    end if;
    p_contact_id := v_lead.contact_id;
  end if;

  v_prob := case p_stage
    when 'Qualification' then 20
    when 'Discovery' then 40
    when 'Proposal' then 60
    when 'Negotiation' then 80
    when 'Closed Won' then 100
    else 0
  end;

  insert into public.deals (
    organization_id, owner_id, account_id, contact_id, lead_id, title,
    amount, currency, stage, win_probability, expected_close_date, created_by
  ) values (
    p_org, v_uid, p_account_id, p_contact_id, p_lead_id, v_title,
    greatest(0, coalesce(p_amount, 0)),
    coalesce(nullif(upper(btrim(p_currency)), ''), 'INR'),
    p_stage, v_prob, p_expected_close_date, v_uid
  ) returning id into v_id;

  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, v_uid, 'deal.created', jsonb_build_object('deal_id', v_id, 'amount', p_amount));
  return v_id;
end
$$;

revoke all on function public.deal_create(uuid, text, numeric, text, text, date, uuid, uuid, uuid) from public, anon;
grant execute on function public.deal_create(uuid, text, numeric, text, text, date, uuid, uuid, uuid) to authenticated;
