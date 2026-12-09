-- Account records are editable only by their creator or workspace managers.
-- Changes are written through a scoped RPC so the table stays read-only to clients.
create or replace function public.account_update(
  p_org uuid,
  p_account_id uuid,
  p_name text,
  p_industry text default null,
  p_website text default null,
  p_phone text default null,
  p_notes text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_account public.accounts;
  v_name text := btrim(coalesce(p_name, ''));
  v_industry text := nullif(btrim(coalesce(p_industry, '')), '');
  v_website text := nullif(btrim(coalesce(p_website, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_changed text[] := '{}';
begin
  if char_length(v_name) not between 1 and 120 then
    raise exception 'Account name is required (1-120 characters).' using errcode = '22023';
  end if;
  if char_length(coalesce(v_industry, '')) > 80 then raise exception 'Industry must be 80 characters or fewer.' using errcode = '22023'; end if;
  if char_length(coalesce(v_website, '')) > 200 then raise exception 'Website must be 200 characters or fewer.' using errcode = '22023'; end if;
  if char_length(coalesce(v_phone, '')) > 40 then raise exception 'Phone must be 40 characters or fewer.' using errcode = '22023'; end if;
  if char_length(coalesce(v_notes, '')) > 2000 then raise exception 'Notes must be 2000 characters or fewer.' using errcode = '22023'; end if;

  select * into v_account from public.accounts
    where id = p_account_id and organization_id = p_org for update;
  if not found then raise exception 'Account not found.' using errcode = 'P0002'; end if;
  if v_account.created_by <> v_uid and v_role not in ('owner', 'admin', 'manager') then
    raise exception 'You do not have permission to edit this account.' using errcode = '42501';
  end if;

  if v_account.name is distinct from v_name then v_changed := array_append(v_changed, 'name'); end if;
  if v_account.industry is distinct from v_industry then v_changed := array_append(v_changed, 'industry'); end if;
  if v_account.website is distinct from v_website then v_changed := array_append(v_changed, 'website'); end if;
  if v_account.phone is distinct from v_phone then v_changed := array_append(v_changed, 'phone'); end if;
  if v_account.notes is distinct from v_notes then v_changed := array_append(v_changed, 'notes'); end if;
  if cardinality(v_changed) = 0 then return; end if;

  update public.accounts set name = v_name, industry = v_industry, website = v_website,
    phone = v_phone, notes = v_notes, updated_at = now()
    where id = p_account_id and organization_id = p_org;
  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, v_uid, 'account.updated', jsonb_build_object('account_id', p_account_id, 'fields', to_jsonb(v_changed)));
end
$$;

revoke all on function public.account_update(uuid, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.account_update(uuid, uuid, text, text, text, text, text) to authenticated;
