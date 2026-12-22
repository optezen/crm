-- 0054: Contact details are private again.
-- 0050 made phone and email readable by anyone with contacts:view, for any contact in the organization whose id they knew. This restores the rule from 0017
-- (details follow the leads a person can see) and keeps what 0050 needed it for: contacts that have an owner, and contacts that have no lead yet.
-- Only this check changes. contact_phone, contact_email, contact_secondary_phone, both list views and crm_update_contact all go through it.
create or replace function public.contact_details_visible(p_contact uuid) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_org uuid; v_owner uuid; v_role text;
begin
  if v_uid is null then return false; end if;
  select organization_id, owner_id into v_org, v_owner from public.contacts where id = p_contact;
  if v_org is null then return false; end if;
  v_role := public.org_role(v_org);
  if v_role is null then return false; end if;
  if not public.perm_ok(v_org, 'contacts', 'view') or not public.perm_ok(v_org, 'leads', 'view') then return false; end if;
  if v_role in ('owner','admin') or coalesce(v_owner = v_uid, false) then return true; end if;
  if exists (select 1 from public.leads l where l.contact_id = p_contact and l.organization_id = v_org
             and public.can_see_lead(l.organization_id, l.assigned_to) and public.perm_scope_ok(l.organization_id, 'leads', l.assigned_to, l.created_by)) then return true; end if;
  -- no lead yet: managers look after these, everyone else needs to own the contact
  return v_role = 'manager' and not exists (select 1 from public.leads l where l.contact_id = p_contact and l.organization_id = v_org);
end $$;
revoke all on function public.contact_details_visible(uuid) from public, anon;
grant execute on function public.contact_details_visible(uuid) to authenticated;
