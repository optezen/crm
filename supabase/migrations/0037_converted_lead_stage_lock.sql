-- A converted lead has entered the deals pipeline and cannot be reopened or
-- marked lost through the lead-stage controls.
create or replace function public.crm_guard_lead_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stages jsonb;
begin
  if tg_op = 'UPDATE'
    and new.stage is distinct from old.stage
    and exists (
      select 1 from public.deals d
      where d.organization_id = old.organization_id
        and d.lead_id = old.id
    ) then
    raise exception 'Converted leads cannot be moved in the lead pipeline.'
      using errcode = '22023';
  end if;

  select definition->'pipeline'->'stages'
    into v_stages
    from public.workspace_configuration_versions
    where organization_id = new.organization_id
      and status = 'published'
    order by revision desc
    limit 1;

  if v_stages is null or jsonb_typeof(v_stages) <> 'array' or not (v_stages ? new.stage) then
    raise exception 'Stage "%" is not in the published lead pipeline.', new.stage
      using errcode = '22023';
  end if;

  return new;
end $$;

revoke all on function public.crm_guard_lead_stage() from public, anon, authenticated;
