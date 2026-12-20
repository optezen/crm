-- Publish the new pipeline inside the publishing transaction before moving
-- leads. The trigger validates each moved lead against the new pipeline; a
-- later validation error rolls the entire transaction back.
create or replace function public.crm_guard_lead_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stages jsonb;
  v_migration_org text := current_setting('app.pipeline_stage_migration_org', true);
begin
  if tg_op = 'UPDATE'
    and new.stage is distinct from old.stage
    and v_migration_org is distinct from old.organization_id::text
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
      and status = case when v_migration_org = new.organization_id::text then 'draft' else 'published' end
    order by revision desc
    limit 1;

  if v_stages is null or jsonb_typeof(v_stages) <> 'array' or not (v_stages ? new.stage) then
    raise exception 'Stage "%" is not in the published lead pipeline.', new.stage
      using errcode = '22023';
  end if;

  return new;
end $$;

revoke all on function public.crm_guard_lead_stage() from public, anon, authenticated;

create or replace function public.publish_workspace_config(p_org uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_draft public.workspace_configuration_versions;
  v_stage text;
  v_n bigint;
  mv jsonb;
  v_moved jsonb := '[]'::jsonb;
  v_cnt integer;
begin
  if public.crm_member_role(p_org) not in ('owner','admin') then
    raise exception 'Only owners and admins can edit the workspace configuration.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ws:' || p_org::text));
  select * into v_draft
    from public.workspace_configuration_versions
    where organization_id = p_org and status = 'draft' for update;
  if not found then raise exception 'There is no saved draft to publish.' using errcode = '22023'; end if;
  perform public.validate_workspace_definition(v_draft.definition);
  perform public.workspace_check_data_protection(p_org, v_draft.definition);

  -- Let the stage guard validate planned moves against the saved draft while
  -- retaining immutable published versions and the atomic publish transaction.
  perform set_config('app.pipeline_stage_migration_org', p_org::text, true);

  for mv in select * from jsonb_array_elements(coalesce(v_draft.definition #> '{pipeline,stageMoves}', '[]'::jsonb)) loop
    with moved as (
      update public.leads
      set stage = mv->>'to', updated_at = now()
      where organization_id = p_org and stage = mv->>'from'
      returning id
    )
    insert into public.lead_activities (organization_id, lead_id, actor_id, kind, body, meta)
      select p_org, id, (select auth.uid()), 'stage_changed', null,
        jsonb_build_object('from', mv->>'from', 'to', mv->>'to', 'reason', 'pipeline_migration', 'revision', v_draft.revision)
      from moved;
    get diagnostics v_cnt = row_count;
    v_moved := v_moved || jsonb_build_array(jsonb_build_object('from', mv->>'from', 'to', mv->>'to', 'leads', v_cnt));
  end loop;

  select l.stage, count(*) into v_stage, v_n
    from public.leads l
    where l.organization_id = p_org
      and not coalesce(v_draft.definition #> '{pipeline,stages}' @> to_jsonb(l.stage), false)
    group by l.stage order by count(*) desc limit 1;
  if v_stage is not null then
    raise exception '% lead(s) are still in the stage "%", which the new pipeline removes. Move them to another stage first, or plan the move in the Pipeline builder.', v_n, v_stage
      using errcode = '22023';
  end if;

  update public.workspace_configuration_versions
    set definition = definition #- '{pipeline,stageMoves}',
        applied_stage_moves = case when jsonb_array_length(v_moved) > 0 then v_moved end
    where id = v_draft.id;
  update public.workspace_configuration_versions
    set status = 'archived'
    where organization_id = p_org and status = 'published';
  update public.workspace_configuration_versions
    set status = 'published'
    where id = v_draft.id;
  insert into public.audit_events (organization_id, actor_id, event_name, payload)
    values (p_org, (select auth.uid()), 'workspace.published', jsonb_build_object('revision', v_draft.revision, 'stage_moves', v_moved));
  perform public.crm_emit(p_org, 'workspace.published', 'workspace', p_org, jsonb_build_object('revision', v_draft.revision));
  return v_draft.revision;
end $$;
