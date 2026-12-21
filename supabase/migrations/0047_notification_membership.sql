-- Resolve membership once per statement instead of invoking is_org_member
-- once for each unread notification. Keep both the recipient and membership
-- checks, including for users removed from a workspace.
alter policy notifications_read on public.notifications
  to authenticated
  using (
    user_id = (select auth.uid())
    and organization_id in (
      select m.organization_id from public.organization_members m
      where m.user_id = (select auth.uid())
    )
  );
