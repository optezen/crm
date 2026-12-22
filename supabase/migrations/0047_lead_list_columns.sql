-- 0047: the lead list shows and filters on data the CRM already keeps: tags, call attempts, last call, the next to-do date, whether the lead became a deal,
-- and the ad campaign it came from (lead_attribution.utm). The view keeps every earlier column in the same order and stays security_invoker, so row-level
-- security on leads, tasks, deals and lead_attribution still decides what each person sees. Plus one checked function to set a lead's tags.

create or replace view public.crm_lead_list with (security_invoker = true) as
  select l.id, l.organization_id, l.stage, l.source, l.summary, l.assigned_to, l.created_at, l.updated_at,
         c.id as contact_id, c.full_name, public.contact_phone(c.id) as phone, public.contact_email(c.id) as email,
         (select count(*) from public.tasks t where t.lead_id = l.id and t.status = 'open')::int as open_tasks,
         not public.contact_details_visible(c.id) as contact_hidden,
         l.tags, l.call_attempts, l.last_called_at,
         (select min(t.due_date) from public.tasks t where t.lead_id = l.id and t.status = 'open') as next_due,
         exists (select 1 from public.deals d where d.lead_id = l.id and d.organization_id = l.organization_id) as converted,
         left(a.utm->>'utm_source', 200) as utm_source, left(a.utm->>'utm_medium', 200) as utm_medium,
         left(a.utm->>'utm_campaign', 200) as utm_campaign, left(a.utm->>'utm_content', 200) as utm_content
  from public.leads l join public.contacts c on c.id = l.contact_id and c.organization_id = l.organization_id
  left join public.lead_attribution a on a.lead_id = l.id and a.organization_id = l.organization_id;
revoke all on public.crm_lead_list from anon, authenticated; grant select on public.crm_lead_list to authenticated;

create index if not exists leads_tags_idx on public.leads using gin (tags);
create index if not exists tasks_open_lead_due_idx on public.tasks (lead_id, due_date) where status = 'open';

-- Replaces a lead's tags. Same access rule as changing its stage (crm_lock_lead). Tags are trimmed, de-duplicated, at most 10 of up to 30 characters.
create or replace function public.crm_set_tags(p_org uuid, p_lead uuid, p_tags text[])
returns text[] language plpgsql security definer set search_path = '' as $$
declare v_lead public.leads := public.crm_lock_lead(p_org, p_lead, public.crm_member_role(p_org)); v_tags text[];
begin
  select coalesce(array_agg(t order by n), '{}') into v_tags from (
    select t, min(n) n from (select btrim(regexp_replace(x, '\s+', ' ', 'g')) t, n from unnest(coalesce(p_tags, '{}')) with ordinality u(x, n)) s
    where t <> '' group by t) d;
  if exists (select 1 from unnest(v_tags) t where char_length(t) > 30) then raise exception 'A tag can be at most 30 characters.' using errcode = '22023'; end if;
  if cardinality(v_tags) > 10 then raise exception 'A lead can have at most 10 tags.' using errcode = '22023'; end if;
  if v_tags = v_lead.tags then return v_tags; end if;
  update public.leads set tags = v_tags where id = p_lead;
  perform public.crm_log(p_org, p_lead, 'updated', null, jsonb_build_object('fields', jsonb_build_array('tags')));
  perform public.crm_emit(p_org, 'lead.updated', 'lead', p_lead, jsonb_build_object('fields', jsonb_build_array('tags')));
  return v_tags;
end $$;
revoke all on function public.crm_set_tags(uuid, uuid, text[]) from public, anon;
grant execute on function public.crm_set_tags(uuid, uuid, text[]) to authenticated;
