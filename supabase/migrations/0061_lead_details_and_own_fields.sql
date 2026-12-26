-- 0061: more details on a lead (company, address, rating, a second phone and email), each business's OWN lead fields, and copying a lead.
-- Additive: earlier columns, functions and rules stay as they are.
-- The standard details are columns. A business's own fields (for a clinic: walk-in date, package purchased...) are described in lead_form_fields and their
-- values are kept in leads.custom, checked by the same record_validate that checks custom modules.

alter table public.contacts add column if not exists secondary_email text
  check (secondary_email is null or (secondary_email = lower(secondary_email) and char_length(secondary_email) <= 254 and secondary_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
-- contacts is readable column by column, so the new one stays unreadable except through this function (same rule as contact_secondary_phone)
create or replace function public.contact_secondary_email(p_contact uuid) returns text language sql stable security definer set search_path = '' as $$
  select c.secondary_email from public.contacts c where c.id = p_contact and public.contact_details_visible(p_contact);
$$;

alter table public.leads
  add column if not exists company text check (char_length(company) <= 150),
  add column if not exists title text check (char_length(title) <= 120),
  add column if not exists website text check (char_length(website) <= 300),
  add column if not exists industry text check (char_length(industry) <= 100),
  add column if not exists employees_count integer check (employees_count between 0 and 10000000),
  add column if not exists annual_revenue numeric(14,2) check (annual_revenue >= 0),
  add column if not exists rating text check (rating in ('Hot','Warm','Cold','Acquired','Active','Market Failed','Project Cancelled','Shut Down')),
  add column if not exists email_opt_out boolean not null default false,
  add column if not exists street text check (char_length(street) <= 250),
  add column if not exists city text check (char_length(city) <= 120),
  add column if not exists state text check (char_length(state) <= 120),
  add column if not exists zip_code text check (char_length(zip_code) <= 30),
  add column if not exists country text check (char_length(country) <= 120),
  add column if not exists updated_by uuid,
  add column if not exists custom jsonb not null default '{}'::jsonb check (jsonb_typeof(custom) = 'object');

create or replace view public.crm_lead_list with (security_invoker = true) as
  select l.id, l.organization_id, l.stage, l.source, l.summary, l.assigned_to, l.created_at, l.updated_at,
         c.id as contact_id, c.full_name, public.contact_phone(c.id) as phone, public.contact_email(c.id) as email,
         (select count(*) from public.tasks t where t.lead_id = l.id and t.status = 'open')::int as open_tasks,
         not public.contact_details_visible(c.id) as contact_hidden,
         l.tags, l.call_attempts, l.last_called_at,
         (select min(t.due_date) from public.tasks t where t.lead_id = l.id and t.status = 'open') as next_due,
         exists (select 1 from public.deals d where d.lead_id = l.id and d.organization_id = l.organization_id) as converted,
         left(a.utm->>'utm_source', 200) as utm_source, left(a.utm->>'utm_medium', 200) as utm_medium,
         left(a.utm->>'utm_campaign', 200) as utm_campaign, left(a.utm->>'utm_content', 200) as utm_content,
         l.company, l.title, public.contact_secondary_phone(c.id) as mobile, public.contact_secondary_email(c.id) as secondary_email,
         l.website, l.industry, l.employees_count, l.annual_revenue, l.rating, l.email_opt_out,
         l.street, l.city, l.state, l.zip_code, l.country, l.created_by, l.updated_by
  from public.leads l join public.contacts c on c.id = l.contact_id and c.organization_id = l.organization_id
  left join public.lead_attribution a on a.lead_id = l.id and a.organization_id = l.organization_id;
revoke all on public.crm_lead_list from anon, authenticated; grant select on public.crm_lead_list to authenticated;

-- ---------- a business's own lead fields ----------
create table public.lead_form_fields (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  fields jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array'),
  updated_by uuid, updated_at timestamptz not null default now()
);
alter table public.lead_form_fields enable row level security;
revoke all on public.lead_form_fields from public, anon, authenticated;
grant select on public.lead_form_fields to authenticated;
create policy lead_form_fields_read on public.lead_form_fields for select to authenticated using (public.is_org_member(organization_id));

create or replace function public.lead_fields_save(p_org uuid, p_fields jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare f jsonb; o jsonb; k text; l text; v_keys text[] := '{}'; v_labels text[] := '{}'; v_old jsonb;
begin
  if coalesce(public.crm_member_role(p_org), '') not in ('owner','admin') then raise exception 'Only owners and admins can change the lead fields.' using errcode = '42501'; end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'array' or jsonb_array_length(p_fields) > 100 then raise exception 'A lead can have at most 100 fields of your own.' using errcode = '22023'; end if;
  for f in select e.value from jsonb_array_elements(p_fields) e loop
    if jsonb_typeof(f) <> 'object' or exists (select 1 from jsonb_object_keys(f) x where x not in ('key','label','kind','section','options','required','archived','currency')) then raise exception 'A lead field is not valid.' using errcode = '22023'; end if;
    k := f->>'key'; l := btrim(coalesce(f->>'label', ''));
    if k is null or k !~ '^[a-z][a-z0-9_]{0,39}$' then raise exception 'Every field needs a short key.' using errcode = '22023'; end if;
    if char_length(l) not between 1 and 60 then raise exception 'Every field needs a name of up to 60 characters.' using errcode = '22023'; end if;
    if k = any(v_keys) or lower(l) = any(v_labels) then raise exception 'There are two fields called "%".', l using errcode = '22023'; end if;
    v_keys := v_keys || k; v_labels := v_labels || lower(l);
    -- phone and email are not offered: values here are seen by everyone who can open the lead, and contact details have their own privacy rule
    if coalesce(f->>'kind', '') not in ('text','long_text','number','currency','date','datetime','yes_no','choice') then raise exception 'The field "%" has an invalid type.', l using errcode = '22023'; end if;
    if coalesce(f->>'section', '') not in ('lead','address','description','tracking') then raise exception 'The field "%" has an invalid section.', l using errcode = '22023'; end if;
    if jsonb_exists(f, 'required') and jsonb_typeof(f->'required') <> 'boolean' or jsonb_exists(f, 'archived') and jsonb_typeof(f->'archived') <> 'boolean' then raise exception 'The field "%" is not valid.', l using errcode = '22023'; end if;
    if jsonb_exists(f, 'currency') and coalesce(f->>'currency', '') !~ '^[A-Z]{3}$' then raise exception 'The field "%" needs a 3-letter currency code such as INR.', l using errcode = '22023'; end if;
    if f->>'kind' = 'choice' then
      -- an empty list is allowed: the dropdown is on the page and the choices can be added later
      if jsonb_typeof(f->'options') is distinct from 'array' or jsonb_array_length(f->'options') > 60
         or exists (select 1 from jsonb_array_elements(f->'options') x where jsonb_typeof(x) <> 'string' or char_length(btrim(x #>> '{}')) not between 1 and 80) then
        raise exception 'The choices of "%" must be a list of up to 60, each up to 80 characters.', l using errcode = '22023'; end if;
      if coalesce((f->>'required')::boolean, false) and jsonb_array_length(f->'options') = 0 then raise exception 'Add choices to "%" before making it required.', l using errcode = '22023'; end if;
    end if;
  end loop;
  perform pg_advisory_xact_lock(hashtextextended('lead_fields:' || p_org::text, 0));
  select fields into v_old from public.lead_form_fields where organization_id = p_org;
  -- what people already filled in is never dropped or made unreadable
  for o in select e.value from jsonb_array_elements(coalesce(v_old, '[]'::jsonb)) e loop
    k := o->>'key'; f := null;
    select e.value into f from jsonb_array_elements(p_fields) e where e.value->>'key' = k;
    if f is not null and (f->>'kind' = o->>'kind' or (f->>'kind' in ('text','long_text','choice') and o->>'kind' in ('text','long_text','choice'))) then continue; end if;
    if exists (select 1 from public.leads where organization_id = p_org and jsonb_exists(custom, k)) then
      if f is null then raise exception 'Some leads already use "%". Hide it instead of removing it.', o->>'label' using errcode = '22023'; end if;
      raise exception 'Some leads already use "%", so its type cannot change.', o->>'label' using errcode = '22023';
    end if;
  end loop;
  insert into public.lead_form_fields (organization_id, fields, updated_by) values (p_org, p_fields, (select auth.uid()))
    on conflict (organization_id) do update set fields = excluded.fields, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_events (organization_id, actor_id, event_name, payload) values (p_org, (select auth.uid()), 'workspace.lead_fields_changed', jsonb_build_object('fields', jsonb_array_length(p_fields)));
end $$;

-- perm_guard as in 0014 with one addition: a role that may add leads but not change them can still fill in the whole form.
create or replace function public.perm_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare j_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end; j_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end; j jsonb := coalesce(to_jsonb(new), to_jsonb(old));
  v_org uuid := (j->>'organization_id')::uuid; v_mod text; v_act text;
begin
  if (select auth.uid()) is null then return coalesce(new, old); end if; -- system actors
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations where id = v_org) then return old; end if; -- cascade from deleting the organization
  v_mod := case tg_table_name when 'leads' then 'leads' when 'contacts' then 'leads' when 'tasks' then 'tasks' when 'appointments' then 'appointments' when 'products' then 'inventory' when 'stock_movements' then 'inventory'
    when 'invoices' then 'billing' when 'invoice_payments' then 'billing' when 'credit_notes' then 'billing' when 'records' then 'custom:' || (j->>'object_key') end;
  if tg_op = 'INSERT' then
    v_act := case when tg_table_name = 'credit_notes' then 'approve' when tg_table_name = 'invoice_payments' and j_new->>'kind' = 'refund' then 'approve' when tg_table_name = 'stock_movements' and j_new->>'kind' <> 'consumption' then 'edit' else 'create' end;
    if tg_table_name = 'stock_movements' and not public.perm_location_ok(v_org, (j_new->>'location_id')::uuid) then raise exception 'Your role cannot use that location.' using errcode = '42501'; end if;
  elsif tg_op = 'DELETE' then v_act := 'archive';
  else
    if (j_new - 'updated_at') = (j_old - 'updated_at') then return new; end if; -- touching updated_at is not an edit
    v_act := case when tg_table_name = 'leads' and j_new->>'assigned_to' is distinct from j_old->>'assigned_to' then 'assign' when tg_table_name = 'invoices' and j_new->>'status' = 'issued' and j_old->>'status' = 'draft' then 'approve'
      when tg_table_name = 'tasks' and j_new->>'owner_id' is distinct from j_old->>'owner_id' then 'assign'
      -- filling in a lead or contact in the same step that added it is still adding it (now() is the start of this transaction; clients cannot write created_at)
      when tg_table_name in ('leads','contacts') and (j_old->>'created_at')::timestamptz = now() and j_old->>'created_by' = (select auth.uid())::text then 'create' else 'edit' end;
  end if;
  if not public.perm_ok(v_org, v_mod, v_act) then raise exception 'Your role does not allow you to % in this module.', v_act using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;

-- ---------- saving ----------
-- Internal: writes the extra details and own fields of a lead the caller was already allowed to change. Only the keys that are sent are touched.
create or replace function public.lead_details_apply(p_org uuid, p_lead uuid, p_details jsonb, p_custom jsonb, p_new boolean) returns text[] language plpgsql security definer set search_path = '' as $$
declare v public.leads; n public.leads; c public.contacts; d jsonb := coalesce(p_details, '{}'::jsonb); v_fields jsonb; v_changed text[] := '{}'; v_mobile text; v_email text; s text; f jsonb;
begin
  if jsonb_typeof(d) <> 'object' then raise exception 'Lead details must be an object.' using errcode = '22023'; end if;
  select * into v from public.leads where id = p_lead and organization_id = p_org for update; n := v;
  select * into c from public.contacts where id = v.contact_id for update; v_mobile := c.secondary_phone; v_email := c.secondary_email;
  if d ? 'company' then n.company := public.crm_norm_text(d->>'company', 150, 'Company'); end if;
  if d ? 'title' then n.title := public.crm_norm_text(d->>'title', 120, 'Title'); end if;
  if d ? 'website' then n.website := public.crm_norm_text(d->>'website', 300, 'Website'); end if;
  if d ? 'industry' then n.industry := public.crm_norm_text(d->>'industry', 100, 'Industry'); end if;
  if d ? 'street' then n.street := public.crm_norm_text(d->>'street', 250, 'Street'); end if;
  if d ? 'city' then n.city := public.crm_norm_text(d->>'city', 120, 'City'); end if;
  if d ? 'state' then n.state := public.crm_norm_text(d->>'state', 120, 'State'); end if;
  if d ? 'zipCode' then n.zip_code := public.crm_norm_text(d->>'zipCode', 30, 'Zip code'); end if;
  if d ? 'country' then n.country := public.crm_norm_text(d->>'country', 120, 'Country'); end if;
  if d ? 'employeesCount' then
    s := nullif(btrim(coalesce(d->>'employeesCount', '')), '');
    if s !~ '^\d{1,8}$' or s::integer > 10000000 then raise exception 'No. of employees must be a whole number up to 10,000,000.' using errcode = '22023'; end if;
    n.employees_count := s::integer; end if;
  if d ? 'annualRevenue' then
    s := nullif(btrim(coalesce(d->>'annualRevenue', '')), '');
    if s !~ '^\d{1,12}(\.\d{1,2})?$' then raise exception 'Annual revenue must be zero or more, with at most 2 decimals.' using errcode = '22023'; end if;
    n.annual_revenue := s::numeric; end if;
  if d ? 'rating' then
    n.rating := nullif(btrim(coalesce(d->>'rating', '')), '');
    if n.rating not in ('Hot','Warm','Cold','Acquired','Active','Market Failed','Project Cancelled','Shut Down') then raise exception 'Choose a rating from the list.' using errcode = '22023'; end if; end if;
  if d ? 'emailOptOut' then
    if jsonb_typeof(d->'emailOptOut') <> 'boolean' then raise exception 'Email opt out must be yes or no.' using errcode = '22023'; end if;
    n.email_opt_out := (d->>'emailOptOut')::boolean; end if;
  -- whoever may not see contact details cannot change them either; a new lead for a known contact fills gaps but never overwrites (same as crm_create_lead)
  if public.contact_details_visible(c.id) then
    if d ? 'mobile' then s := public.crm_norm_phone(d->>'mobile'); v_mobile := case when p_new then coalesce(c.secondary_phone, s) else s end; end if;
    if d ? 'secondaryEmail' then s := public.crm_norm_email(d->>'secondaryEmail'); v_email := case when p_new then coalesce(c.secondary_email, s) else s end; end if;
  end if;
  if p_custom is not null then
    select fields into v_fields from public.lead_form_fields where organization_id = p_org;
    -- record_validate knows plain text; a long text is one, and a date with a time is one in a fixed shape
    n.custom := public.record_validate(jsonb_build_object('fields', coalesce((select jsonb_agg(case when e.value->>'kind' in ('long_text','datetime') then e.value || '{"kind":"text"}'::jsonb else e.value end) from jsonb_array_elements(v_fields) e), '[]'::jsonb)), p_custom, v.custom);
    for f in select e.value from jsonb_array_elements(coalesce(v_fields, '[]'::jsonb)) e loop
      if n.custom->(f->>'key') is distinct from v.custom->(f->>'key') then
        if f->>'kind' = 'datetime' and jsonb_exists(n.custom, f->>'key') then
          begin
            s := n.custom->>(f->>'key'); if s !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' or extract(year from s::timestamp) not between 1900 and 2200 then raise exception 'x'; end if;
          exception when others then raise exception '"%" must be a valid date and time.', f->>'label' using errcode = '22023'; end;
        end if;
        v_changed := v_changed || (f->>'label');
      end if;
    end loop;
  end if;
  v_changed := (select coalesce(array_agg(x.t), '{}') from (values ('company', v.company is distinct from n.company), ('title', v.title is distinct from n.title), ('website', v.website is distinct from n.website), ('industry', v.industry is distinct from n.industry),
    ('employees', v.employees_count is distinct from n.employees_count), ('annual revenue', v.annual_revenue is distinct from n.annual_revenue), ('rating', v.rating is distinct from n.rating), ('email opt out', v.email_opt_out is distinct from n.email_opt_out),
    ('address', (v.street, v.city, v.state, v.zip_code, v.country) is distinct from (n.street, n.city, n.state, n.zip_code, n.country)),
    ('mobile', c.secondary_phone is distinct from v_mobile), ('secondary email', c.secondary_email is distinct from v_email)) x(t, changed) where x.changed) || v_changed;
  if cardinality(v_changed) = 0 then return v_changed; end if;
  if (c.secondary_phone, c.secondary_email) is distinct from (v_mobile, v_email) then update public.contacts set secondary_phone = v_mobile, secondary_email = v_email, updated_at = now() where id = c.id; end if;
  update public.leads set company = n.company, title = n.title, website = n.website, industry = n.industry, employees_count = n.employees_count, annual_revenue = n.annual_revenue, rating = n.rating, email_opt_out = n.email_opt_out,
    street = n.street, city = n.city, state = n.state, zip_code = n.zip_code, country = n.country, custom = n.custom, updated_by = (select auth.uid()), updated_at = now() where id = p_lead;
  return v_changed;
end $$;

-- The whole lead form in one step: if any part is refused, nothing is saved. p_lead null creates a lead.
-- p_core: fullName, phone, email, source, summary, and for a new lead stage and assignedTo. p_custom null leaves the business's own fields alone.
create or replace function public.crm_save_lead(p_org uuid, p_lead uuid, p_core jsonb, p_details jsonb default null, p_custom jsonb default null, p_follow_up date default null, p_utm jsonb default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_lead; v_changed text[]; v_owner uuid; v_utm jsonb;
begin
  if p_core is null or jsonb_typeof(p_core) <> 'object' then raise exception 'Lead details must be an object.' using errcode = '22023'; end if;
  if p_lead is null then
    v_owner := nullif(p_core->>'assignedTo', '')::uuid;
    v_id := public.crm_create_lead(p_org, p_core->>'fullName', p_core->>'phone', p_core->>'email', p_core->>'source', p_core->>'summary', p_core->>'stage', v_owner);
    perform public.lead_details_apply(p_org, v_id, jsonb_strip_nulls(p_details), p_custom, true);
    select jsonb_object_agg(e.key, btrim(e.value)) into v_utm from jsonb_each_text(coalesce(p_utm, '{}'::jsonb)) e where btrim(coalesce(e.value, '')) <> '';
    if v_utm is not null then
      if exists (select 1 from jsonb_each_text(v_utm) e where e.key not in ('utm_source','utm_medium','utm_campaign','utm_adset','utm_content') or char_length(e.value) > 200) then raise exception 'Each UTM value can be at most 200 characters.' using errcode = '22023'; end if;
      insert into public.lead_attribution (lead_id, organization_id, provider, utm) values (v_id, p_org, 'manual', v_utm);
    end if;
    if p_follow_up is not null then perform public.crm_create_task(p_org, v_id, 'Follow up', coalesce(v_owner, (select auth.uid())), p_follow_up); end if;
    return v_id;
  end if;
  perform public.crm_update_lead(p_org, p_lead, p_core->>'fullName', p_core->>'phone', p_core->>'email', p_core->>'source', p_core->>'summary'); -- checks that the caller may change this lead
  v_changed := public.lead_details_apply(p_org, p_lead, p_details, p_custom, false);
  if cardinality(v_changed) > 0 then
    perform public.crm_log(p_org, p_lead, 'updated', null, jsonb_build_object('fields', to_jsonb(v_changed)));
    perform public.crm_emit(p_org, 'lead.updated', 'lead', p_lead, jsonb_build_object('fields', to_jsonb(v_changed)));
  end if;
  return p_lead;
end $$;

-- Copies a lead for the same person: the standard details and tags, in the first stage. Your own fields are left out, because they record what happened to the first one (payments, calls, visits).
create or replace function public.crm_clone_lead(p_org uuid, p_lead uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text := public.crm_member_role(p_org); s public.leads; v_stage text := public.crm_stages(p_org)->>0; v_owner uuid; v_new uuid;
begin
  if not public.perm_ok(p_org, 'leads', 'create') then raise exception 'You do not have permission to create leads.' using errcode = '42501'; end if;
  select * into s from public.leads where id = p_lead and organization_id = p_org;
  if not found or not public.perm_ok(p_org, 'leads', 'view') or not public.can_see_lead(p_org, s.assigned_to) or not public.perm_scope_ok(p_org, 'leads', s.assigned_to, s.created_by) then raise exception 'Lead not found.' using errcode = 'P0002'; end if;
  v_owner := case when v_role = 'employee' then v_uid else s.assigned_to end;
  insert into public.leads (organization_id, contact_id, stage, source, summary, assigned_to, tags, company, title, website, industry, employees_count, annual_revenue, rating, email_opt_out, street, city, state, zip_code, country, created_by)
    values (p_org, s.contact_id, v_stage, s.source, s.summary, v_owner, s.tags, s.company, s.title, s.website, s.industry, s.employees_count, s.annual_revenue, s.rating, s.email_opt_out, s.street, s.city, s.state, s.zip_code, s.country, v_uid) returning id into v_new;
  perform public.crm_log(p_org, v_new, 'created', null, jsonb_build_object('stage', v_stage, 'source', s.source, 'cloned_from', p_lead));
  perform public.crm_emit(p_org, 'lead.created', 'lead', v_new, jsonb_build_object('contact_id', s.contact_id, 'stage', v_stage, 'source', s.source, 'assigned_to', v_owner));
  return v_new;
end $$;

revoke all on function public.contact_secondary_email(uuid), public.lead_fields_save(uuid, jsonb), public.lead_details_apply(uuid, uuid, jsonb, jsonb, boolean),
  public.crm_save_lead(uuid, uuid, jsonb, jsonb, jsonb, date, jsonb), public.crm_clone_lead(uuid, uuid) from public, anon, authenticated;
grant execute on function public.contact_secondary_email(uuid), public.lead_fields_save(uuid, jsonb), public.crm_save_lead(uuid, uuid, jsonb, jsonb, jsonb, date, jsonb), public.crm_clone_lead(uuid, uuid) to authenticated;
