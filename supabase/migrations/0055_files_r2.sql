-- 0055: Files and photos, stored in Cloudflare R2 (bucket optezen-files). Postgres keeps only the record; the bytes never pass through the database.
-- Flow: file_begin_upload (checks membership, type, size, quota) -> the app signs a short-lived PUT URL for object_key -> browser uploads to R2
--       -> the app confirms the object exists with the declared size -> file_mark_ready. Reads go through RLS, then a short-lived signed GET URL.
-- Object keys never contain the file name or any customer data. Deleting marks the row; the Cloudflare cron removes the object later (files_purge_*).
create table public.files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  object_key text not null unique,
  name text not null check (char_length(name) between 1 and 200),
  content_type text not null check (char_length(content_type) <= 100),
  size_bytes bigint not null check (size_bytes between 1 and 26214400), -- 25 MB per file
  record_type text check (record_type in ('lead', 'contact')),
  record_id uuid,
  status text not null default 'pending' check (status in ('pending', 'ready', 'deleted')),
  uploaded_by uuid not null,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  deleted_at timestamptz,
  check ((record_type is null) = (record_id is null))
);
create index files_org_record on public.files (organization_id, record_type, record_id) where status = 'ready';
create index files_purge on public.files (status, created_at) where status <> 'ready';
alter table public.files enable row level security;
revoke all on public.files from anon, authenticated;
grant select on public.files to authenticated;

-- Types a browser may upload. No SVG or HTML (they can run script when opened). Audio is for voice onboarding recordings.
create or replace function public.file_type_allowed(p_type text) returns boolean language sql immutable set search_path = '' as $$
  select p_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'application/pdf', 'text/csv', 'text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav')
$$;

-- A file linked to a lead or contact is visible only to people who can see that lead or contact's details. Unlinked files: any member.
create or replace function public.file_record_visible(p_org uuid, p_type text, p_id uuid) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_assigned uuid;
begin
  if p_type is null then return public.is_org_member(p_org); end if;
  if p_type = 'lead' then
    select assigned_to into v_assigned from public.leads where id = p_id and organization_id = p_org;
    return found and public.perm_ok(p_org, 'leads', 'view') and public.can_see_lead(p_org, v_assigned);
  end if;
  if p_type = 'contact' then return exists (select 1 from public.contacts where id = p_id and organization_id = p_org) and public.contact_details_visible(p_id); end if;
  return false;
end $$;

create policy files_read on public.files for select to authenticated
  using (status = 'ready' and public.is_org_member(organization_id) and public.file_record_visible(organization_id, record_type, record_id));

create or replace function public.file_begin_upload(p_org uuid, p_name text, p_content_type text, p_size bigint, p_record_type text default null, p_record_id uuid default null)
returns table (id uuid, object_key text) language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid := gen_random_uuid(); v_key text; v_used bigint; v_recent int;
begin
  if v_uid is null or not public.is_org_member(p_org) then raise exception 'Not a member of this workspace.' using errcode = '42501'; end if;
  if not public.file_type_allowed(p_content_type) then raise exception 'This file type cannot be uploaded.' using errcode = '22023'; end if;
  if p_size is null or p_size < 1 or p_size > 26214400 then raise exception 'Files must be between 1 byte and 25 MB.' using errcode = '22023'; end if;
  if p_name is null or char_length(btrim(p_name)) = 0 then raise exception 'A file name is required.' using errcode = '22023'; end if;
  if (p_record_type is null) <> (p_record_id is null) then raise exception 'Give both record type and record id, or neither.' using errcode = '22023'; end if;
  if p_record_type is not null and not public.file_record_visible(p_org, p_record_type, p_record_id) then raise exception 'Record not found.' using errcode = '42501'; end if;
  -- Abuse limits: 60 upload starts per person per hour; 2 GB per workspace (raise per plan later).
  select count(*) into v_recent from public.files f where f.uploaded_by = v_uid and f.created_at > now() - interval '1 hour';
  if v_recent >= 60 then raise exception 'Too many uploads. Try again later.' using errcode = '54000'; end if;
  select coalesce(sum(f.size_bytes), 0) into v_used from public.files f where f.organization_id = p_org and f.status <> 'deleted';
  if v_used + p_size > 2147483648 then raise exception 'This workspace has used its file storage.' using errcode = '54000'; end if;
  v_key := format('org/%s/%s/%s', p_org, to_char(now() at time zone 'utc', 'YYYY/MM'), v_id);
  insert into public.files (id, organization_id, object_key, name, content_type, size_bytes, record_type, record_id, uploaded_by)
  values (v_id, p_org, v_key, left(regexp_replace(btrim(p_name), '[\x00-\x1f\x7f/\\]', '_', 'g'), 200), p_content_type, p_size, p_record_type, p_record_id, v_uid);
  return query select v_id, v_key;
end $$;

-- Called by the app after it has checked (HEAD) that the object exists in R2 with the declared size. Only the uploader, only once.
create or replace function public.file_mark_ready(p_id uuid) returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.files set status = 'ready', ready_at = now() where id = p_id and uploaded_by = (select auth.uid()) and status = 'pending';
  return found;
end $$;

-- What the app needs to sign an upload confirmation for the caller's own pending file (pending rows are not visible through files_read).
create or replace function public.file_pending(p_id uuid) returns table (object_key text, size_bytes bigint, content_type text) language sql stable security definer set search_path = '' as $$
  select f.object_key, f.size_bytes, f.content_type from public.files f where f.id = p_id and f.uploaded_by = (select auth.uid()) and f.status = 'pending'
$$;

-- The uploader, or an owner/admin, may delete. The object is removed from R2 later by the cron.
create or replace function public.file_delete(p_id uuid) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_org uuid; v_by uuid;
begin
  select organization_id, uploaded_by into v_org, v_by from public.files where id = p_id and status <> 'deleted';
  if v_org is null or not public.is_org_member(v_org) then return false; end if;
  if v_by is distinct from (select auth.uid()) and coalesce(public.org_role(v_org), '') not in ('owner', 'admin') then raise exception 'Only the uploader or an admin can delete this file.' using errcode = '42501'; end if;
  update public.files set status = 'deleted', deleted_at = now() where id = p_id;
  return true;
end $$;

-- Cron: objects to remove from R2 (deleted files, and uploads never confirmed within a day), then forget them.
create or replace function public.files_purge_claim(p_limit integer default 200) returns table (id uuid, object_key text) language sql stable security definer set search_path = '' as $$
  select f.id, f.object_key from public.files f
  where (f.status = 'deleted' and f.deleted_at < now() - interval '1 hour') or (f.status = 'pending' and f.created_at < now() - interval '1 day')
  order by f.created_at limit least(greatest(p_limit, 1), 1000)
$$;
create or replace function public.files_purge_done(p_ids uuid[]) returns integer language sql volatile security definer set search_path = '' as $$
  with d as (delete from public.files f where f.id = any(p_ids) and f.status <> 'ready' returning 1) select count(*)::int from d
$$;

revoke all on function public.file_type_allowed(text), public.file_record_visible(uuid, text, uuid), public.file_begin_upload(uuid, text, text, bigint, text, uuid),
  public.file_mark_ready(uuid), public.file_pending(uuid), public.file_delete(uuid), public.files_purge_claim(integer), public.files_purge_done(uuid[]) from public, anon, authenticated;
grant execute on function public.file_record_visible(uuid, text, uuid), public.file_begin_upload(uuid, text, text, bigint, text, uuid), public.file_mark_ready(uuid),
  public.file_pending(uuid), public.file_delete(uuid) to authenticated;
grant execute on function public.files_purge_claim(integer), public.files_purge_done(uuid[]) to service_role, optizen_worker;
