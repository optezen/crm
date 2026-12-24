-- 0055: Per-user customizable page layouts (starting with Lead detail overview).
-- Each member can arrange, move, show/hide sections and fields on their Lead page.
-- Row-level security restricts reads to the user's own rows in their organization; writes go through save_user_page_layout().

create table if not exists public.user_page_layouts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  page_key text not null check (page_key ~ '^[a-z0-9_:-]{1,64}$'),
  layout jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id, page_key)
);

alter table public.user_page_layouts enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'user_page_layouts' and policyname = 'user_page_layouts_read'
  ) then
    create policy user_page_layouts_read on public.user_page_layouts
      for select to authenticated
      using (user_id = (select auth.uid()) and public.org_role(organization_id) is not null);
  end if;
end $$;

revoke all on public.user_page_layouts from public, anon, authenticated;
grant select on public.user_page_layouts to authenticated;

create or replace function public.save_user_page_layout(
  p_org uuid,
  p_page_key text,
  p_layout jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or public.org_role(p_org) is null then
    raise exception 'Sign in to an active workspace first.' using errcode = '42501';
  end if;
  if p_page_key is null or p_page_key !~ '^[a-z0-9_:-]{1,64}$' then
    raise exception 'Invalid page layout key.' using errcode = '22023';
  end if;
  if p_layout is null or jsonb_typeof(p_layout) <> 'object' or octet_length(p_layout::text) > 16384 then
    raise exception 'Invalid layout configuration.' using errcode = '22023';
  end if;

  insert into public.user_page_layouts (organization_id, user_id, page_key, layout, updated_at)
  values (p_org, v_uid, p_page_key, p_layout, now())
  on conflict (organization_id, user_id, page_key)
  do update set layout = excluded.layout, updated_at = now();

  return p_layout;
end $$;

revoke all on function public.save_user_page_layout(uuid, text, jsonb) from public, anon;
grant execute on function public.save_user_page_layout(uuid, text, jsonb) to authenticated;
