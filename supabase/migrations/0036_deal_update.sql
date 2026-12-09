-- Editable deal details stay scoped to the active workspace and leave an audit trail.
create or replace function public.deal_update(
  p_org uuid,
  p_deal_id uuid,
  p_title text,
  p_amount numeric,
  p_currency text,
  p_expected_close_date date default null,
  p_account_id uuid default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_deal public.deals;
  v_title text := btrim(coalesce(p_title, ''));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_fields text[] := '{}';
begin
  if char_length(v_title) not between 1 and 140 then
    raise exception 'Deal title is required (1-140 characters).' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 0 or p_amount > 999999999999.99 then
    raise exception 'Deal amount must be between 0 and 999999999999.99.' using errcode = '22023';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'Currency must be a 3-letter code.' using errcode = '22023';
  end if;
  if p_account_id is not null and not exists (
    select 1 from public.accounts where id = p_account_id and organization_id = p_org
  ) then
    raise exception 'Choose an account in this workspace.' using errcode = '22023';
  end if;

  select * into v_deal from public.deals
    where id = p_deal_id and organization_id = p_org for update;
  if not found then raise exception 'Deal not found.' using errcode = 'P0002'; end if;
  if v_deal.created_by <> v_uid and v_role not in ('owner', 'admin', 'manager') then
    raise exception 'You do not have permission to edit this deal.' using errcode = '42501';
  end if;

  if v_deal.title is distinct from v_title then v_fields := array_append(v_fields, 'title'); end if;
  if v_deal.amount is distinct from p_amount then v_fields := array_append(v_fields, 'amount'); end if;
  if v_deal.currency is distinct from v_currency then v_fields := array_append(v_fields, 'currency'); end if;
  if v_deal.expected_close_date is distinct from p_expected_close_date then v_fields := array_append(v_fields, 'expected_close_date'); end if;
  if v_deal.account_id is distinct from p_account_id then v_fields := array_append(v_fields, 'account_id'); end if;
  if cardinality(v_fields) = 0 then return; end if;

  update public.deals set title = v_title, amount = p_amount, currency = v_currency,
    expected_close_date = p_expected_close_date, account_id = p_account_id, updated_at = now()
    where id = p_deal_id and organization_id = p_org;
  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, v_uid, 'deal.updated', jsonb_build_object('deal_id', p_deal_id, 'fields', to_jsonb(v_fields)));
end
$$;

revoke all on function public.deal_update(uuid, uuid, text, numeric, text, date, uuid) from public, anon;
grant execute on function public.deal_update(uuid, uuid, text, numeric, text, date, uuid) to authenticated;
