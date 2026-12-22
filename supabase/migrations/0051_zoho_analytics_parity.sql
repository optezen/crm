-- 0051: Zoho CRM Analytics parity — Saved Custom Reports, Folders, and Favorites.

create table if not exists public.saved_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  folder text not null default 'Custom Reports',
  name text not null,
  description text,
  chart_type text not null default 'table' check (chart_type in ('kpi','line','bar','pie','table','funnel')),
  query jsonb not null,
  is_favorite boolean not null default false,
  is_shared boolean not null default true,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists saved_reports_org_folder_idx on public.saved_reports (organization_id, folder, created_at desc);

alter table public.saved_reports enable row level security;
drop policy if exists saved_reports_read on public.saved_reports;
create policy saved_reports_read on public.saved_reports for select to authenticated using (
  public.org_role(organization_id) is not null and (is_shared or created_by = (select auth.uid()))
);

create or replace function public.crm_save_report(
  p_org uuid,
  p_name text,
  p_folder text default 'Custom Reports',
  p_description text default null,
  p_chart_type text default 'table',
  p_query jsonb default '{}'::jsonb,
  p_shared boolean default true,
  p_report_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := public.crm_member_role(p_org);
  v_name text := public.crm_norm_text(p_name, 100, 'Report name');
  v_folder text := coalesce(public.crm_norm_text(p_folder, 60, 'Folder'), 'Custom Reports');
  v_desc text := public.crm_norm_text(p_description, 500, 'Description');
  v_chart text := coalesce(nullif(btrim(p_chart_type), ''), 'table');
  v_shared boolean := coalesce(p_shared, true) and v_role in ('owner','admin','manager');
  v_id uuid;
begin
  if v_name is null then raise exception 'Enter a report name.' using errcode = '22023'; end if;
  if v_chart not in ('kpi','line','bar','pie','table','funnel') then raise exception 'Invalid chart type.' using errcode = '22023'; end if;
  if p_report_id is not null then
    update public.saved_reports set
      name = v_name, folder = v_folder, description = v_desc, chart_type = v_chart,
      query = p_query, is_shared = v_shared, updated_at = now()
    where id = p_report_id and organization_id = p_org and (created_by = v_uid or v_role in ('owner','admin','manager'))
    returning id into v_id;
    if v_id is null then raise exception 'Report not found.' using errcode = 'P0002'; end if;
    return v_id;
  end if;
  insert into public.saved_reports (organization_id, folder, name, description, chart_type, query, is_shared, created_by)
  values (p_org, v_folder, v_name, v_desc, v_chart, p_query, v_shared, v_uid)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.crm_save_report(uuid, text, text, text, text, jsonb, boolean, uuid) from public, anon;
grant execute on function public.crm_save_report(uuid, text, text, text, text, jsonb, boolean, uuid) to authenticated;

create or replace function public.crm_toggle_report_favorite(p_org uuid, p_report uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_fav boolean;
begin
  perform public.crm_member_role(p_org);
  update public.saved_reports set is_favorite = not is_favorite, updated_at = now()
  where id = p_report and organization_id = p_org
  returning is_favorite into v_fav;
  if not found then raise exception 'Report not found.' using errcode = 'P0002'; end if;
  return v_fav;
end $$;
revoke all on function public.crm_toggle_report_favorite(uuid, uuid) from public, anon;
grant execute on function public.crm_toggle_report_favorite(uuid, uuid) to authenticated;

create or replace function public.crm_delete_report(p_org uuid, p_report uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text := public.crm_member_role(p_org);
begin
  delete from public.saved_reports
  where id = p_report and organization_id = p_org and (created_by = v_uid or v_role in ('owner','admin','manager'));
  if not found then raise exception 'Report not found.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.crm_delete_report(uuid, uuid) from public, anon;
grant execute on function public.crm_delete_report(uuid, uuid) to authenticated;
