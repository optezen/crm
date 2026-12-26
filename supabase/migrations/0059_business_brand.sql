-- A business's own name, logo and web address. Additive: existing functions keep their signatures and rules.
-- Visible without signing in, by design (the sign-in page of a business shows them): name and logo only, looked up by an exact address.
create or replace function public.brand_slug_reserved(p text) returns boolean language sql immutable set search_path = '' as $$
  select p = any (array['www','app','api','admin','mail','email','smtp','imap','ftp','cdn','static','assets','files','help','support','docs','blog','status','login','signin','signup','auth','account','accounts','billing','pay','payments','secure','security','dev','test','staging','demo','preview','crm','optezen','optizen','root','system','webhook','webhooks','ns1','ns2'])
$$;
create or replace function public.brand_slug_free(p_name text, p_org uuid) returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_base text := left(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]', '', 'g'), 26); v text; n integer := 1;
begin
  -- names in other scripts have no letters left: use a neutral address the owner can change
  if length(v_base) < 3 then v_base := 'team' || substr(replace(p_org::text, '-', ''), 1, 6); end if;
  perform pg_advisory_xact_lock(hashtextextended('brand_slug', 0));
  v := v_base;
  while public.brand_slug_reserved(v) or exists (select 1 from public.organizations where slug = v and id <> p_org) loop n := n + 1; v := v_base || n; end loop;
  return v;
end $$;

alter table public.organizations add column slug text;
do $$ declare o record; begin
  for o in select id, name from public.organizations order by created_at, id loop
    update public.organizations set slug = public.brand_slug_free(o.name, o.id) where id = o.id;
  end loop;
end $$;
alter table public.organizations alter column slug set not null,
  add column logo_version text check (logo_version ~ '^[0-9a-f]{12}$'),
  add constraint organizations_slug_format check (slug ~ '^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$'),
  add constraint organizations_slug_key unique (slug);

create or replace function public.brand_slug_default() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.slug is null then new.slug := public.brand_slug_free(new.name, new.id); end if; return new; end $$;
create trigger organizations_slug_default before insert on public.organizations for each row execute function public.brand_slug_default();

create table public.organization_logos (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  png bytea not null check (octet_length(png) between 60 and 204800),
  updated_at timestamptz not null default now()
);
alter table public.organization_logos enable row level security;
revoke all on public.organization_logos from public, anon, authenticated;

-- Name and address. The name is also copied into the published setup (a new version, history is kept) because bills and AI read it there.
create or replace function public.brand_save(p_org uuid, p_name text, p_slug text) returns void language plpgsql security definer set search_path = '' as $$
declare v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); v_slug text := lower(btrim(coalesce(p_slug, ''))); o public.organizations; v_live public.workspace_configuration_versions; v_max integer;
begin
  if coalesce(public.crm_member_role(p_org), '') not in ('owner','admin') then raise exception 'Only owners and admins can change the business name and address.' using errcode = '42501'; end if;
  if char_length(v_name) not between 2 and 80 then raise exception 'Enter a business name of 2 to 80 characters.' using errcode = '22023'; end if;
  if v_slug !~ '^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$' then raise exception 'Use 3 to 40 small letters, numbers or dashes for the web address.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('ws:' || p_org::text));
  select * into o from public.organizations where id = p_org for update;
  if v_slug <> o.slug and public.brand_slug_reserved(v_slug) then raise exception 'That web address is not available. Try another one.' using errcode = '22023'; end if;
  if v_name = o.name and v_slug = o.slug then return; end if;
  begin
    update public.organizations set name = v_name, slug = v_slug where id = p_org;
  exception when unique_violation then raise exception 'That web address is taken. Try another one.' using errcode = '22023'; end;
  if v_name <> o.name then
    select * into v_live from public.workspace_configuration_versions where organization_id = p_org and status = 'published' order by revision desc limit 1;
    if found then
      select max(revision) into v_max from public.workspace_configuration_versions where organization_id = p_org;
      -- a saved draft stays the newest, so publishing it later still wins
      update public.workspace_configuration_versions set definition = definition || jsonb_build_object('businessName', v_name), revision = v_max + 2 where organization_id = p_org and status = 'draft';
      update public.workspace_configuration_versions set status = 'archived' where organization_id = p_org and status = 'published';
      insert into public.workspace_configuration_versions (organization_id, revision, status, definition, created_by)
        values (p_org, v_max + 1, 'published', v_live.definition || jsonb_build_object('businessName', v_name), (select auth.uid()));
    end if;
  end if;
  insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, (select auth.uid()), 'workspace.brand_changed', jsonb_build_object('name_changed', v_name <> o.name, 'address_changed', v_slug <> o.slug));
end $$;

-- One small PNG (the browser converts and shrinks whatever was chosen). Null removes it.
create or replace function public.brand_logo_save(p_org uuid, p_png text) returns text language plpgsql security definer set search_path = '' as $$
declare v bytea; v_version text; w integer; h integer;
begin
  if coalesce(public.crm_member_role(p_org), '') not in ('owner','admin') then raise exception 'Only owners and admins can change the logo.' using errcode = '42501'; end if;
  if p_png is null then
    delete from public.organization_logos where organization_id = p_org;
  else
    if length(p_png) > 280000 then raise exception 'That logo is too large.' using errcode = '22023'; end if;
    begin v := decode(p_png, 'base64'); exception when others then raise exception 'That file is not a picture we can use.' using errcode = '22023'; end;
    if octet_length(v) not between 60 and 204800 or substr(v, 1, 8) <> '\x89504e470d0a1a0a'::bytea or substr(v, 13, 4) <> '\x49484452'::bytea then raise exception 'That file is not a picture we can use.' using errcode = '22023'; end if;
    w := (get_byte(v, 16) << 24) + (get_byte(v, 17) << 16) + (get_byte(v, 18) << 8) + get_byte(v, 19); h := (get_byte(v, 20) << 24) + (get_byte(v, 21) << 16) + (get_byte(v, 22) << 8) + get_byte(v, 23);
    if w not between 1 and 1024 or h not between 1 and 1024 then raise exception 'That logo is too large.' using errcode = '22023'; end if;
    insert into public.organization_logos (organization_id, png) values (p_org, v) on conflict (organization_id) do update set png = excluded.png, updated_at = now();
    v_version := left(encode(sha256(v), 'hex'), 12);
  end if;
  update public.organizations set logo_version = v_version where id = p_org;
  insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, (select auth.uid()), 'workspace.logo_changed', jsonb_build_object('removed', p_png is null));
  return v_version;
end $$;

create or replace function public.public_brand(p_slug text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', name, 'slug', slug, 'logo', logo_version) from public.organizations where slug = lower(p_slug)
$$;
create or replace function public.public_brand_logo(p_slug text) returns text language sql stable security definer set search_path = '' as $$
  select translate(encode(l.png, 'base64'), E'\n', '') from public.organizations o join public.organization_logos l on l.organization_id = o.id where o.slug = lower(p_slug)
$$;

revoke all on function public.brand_slug_reserved(text), public.brand_slug_free(text, uuid), public.brand_slug_default(), public.brand_save(uuid, text, text), public.brand_logo_save(uuid, text), public.public_brand(text), public.public_brand_logo(text) from public, anon, authenticated;
grant execute on function public.brand_save(uuid, text, text), public.brand_logo_save(uuid, text) to authenticated;
grant execute on function public.public_brand(text), public.public_brand_logo(text) to anon, authenticated;
