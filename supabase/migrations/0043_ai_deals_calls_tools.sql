-- 0043: AI Assistant read tools for Deals (date range, stage) and Call Logs (outcome, direction, days).

create or replace function public.ai_tool_list_deals(
  p_org uuid,
  p_stage text default null,
  p_days integer default null,
  p_limit integer default 15
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_rows jsonb; v_total bigint;
begin
  perform public.crm_member_role(p_org);
  select count(*) into v_total from public.deals d
    where d.organization_id = p_org
      and (p_stage is null or lower(d.stage) = lower(p_stage))
      and (p_days is null or d.created_at >= now() - make_interval(days => greatest(1, least(p_days, 365))));

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
    select d.id, d.title, d.amount, d.currency, d.stage, d.win_probability, d.expected_close_date, d.created_at
    from public.deals d
    where d.organization_id = p_org
      and (p_stage is null or lower(d.stage) = lower(p_stage))
      and (p_days is null or d.created_at >= now() - make_interval(days => greatest(1, least(p_days, 365))))
    order by d.created_at desc
    limit greatest(1, least(coalesce(p_limit, 15), 25))
  ) t;

  return jsonb_build_object('total', v_total, 'items', v_rows);
end $$;

create or replace function public.ai_tool_list_calls(
  p_org uuid,
  p_outcome text default null,
  p_days integer default null,
  p_limit integer default 15
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_rows jsonb; v_summary jsonb;
begin
  perform public.crm_member_role(p_org);
  select coalesce(jsonb_object_agg(outcome, cnt), '{}'::jsonb) into v_summary from (
    select c.outcome, count(*) as cnt from public.crm_calls c
    where c.organization_id = p_org
      and (p_days is null or c.called_at >= now() - make_interval(days => greatest(1, least(p_days, 365))))
    group by c.outcome
  ) s;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
    select c.id, c.direction, c.outcome, c.duration_sec, c.notes, c.called_at
    from public.crm_calls c
    where c.organization_id = p_org
      and (p_outcome is null or lower(c.outcome) = lower(p_outcome))
      and (p_days is null or c.called_at >= now() - make_interval(days => greatest(1, least(p_days, 365))))
    order by c.called_at desc
    limit greatest(1, least(coalesce(p_limit, 15), 25))
  ) t;

  return jsonb_build_object('by_outcome', v_summary, 'items', v_rows);
end $$;

revoke all on function public.ai_tool_list_deals(uuid, text, integer, integer),
  public.ai_tool_list_calls(uuid, text, integer, integer) from public, anon;
grant execute on function public.ai_tool_list_deals(uuid, text, integer, integer),
  public.ai_tool_list_calls(uuid, text, integer, integer) to authenticated;
