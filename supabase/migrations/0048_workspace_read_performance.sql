-- Resolve organization-level access once per statement. Row ownership, custom
-- scopes, and the existing task-to-visible-lead restriction still apply per row.
-- Same role matrix as can_see_lead in 0004.
alter policy leads_read on public.leads using (
  organization_id in (
    select m.organization_id from public.organization_members m
    where m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ) or (
    (assigned_to is null or assigned_to = (select auth.uid()))
    and organization_id in (
      select m.organization_id from public.organization_members m
      where m.user_id = (select auth.uid()) and m.role is not null
    )
  )
);

alter policy perm_view on public.leads using (
  organization_id in (
    select m.organization_id from public.organization_members m
    where m.user_id = (select auth.uid()) and public.perm_ok(m.organization_id,'leads','view')
  )
  and public.perm_scope_ok(organization_id,'leads',assigned_to,created_by)
);

alter policy perm_view on public.tasks using (
  organization_id in (
    select m.organization_id from public.organization_members m
    where m.user_id = (select auth.uid()) and public.perm_ok(m.organization_id,'tasks','view')
  )
  and public.perm_scope_ok(organization_id,'tasks',owner_id,created_by)
);
