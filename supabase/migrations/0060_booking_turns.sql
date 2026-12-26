-- 0060: bookings for one staff member are taken one at a time.
-- The overlap constraint already kept a slot from being given twice, but people booking the same
-- slot in the same instant could block each other until Postgres ended one with "deadlock detected"
-- a second later. Taking a short lock per staff member first lets the next booking wait its turn,
-- see the slot is gone and get the plain message. The function is now volatile so the check after
-- the wait reads what the booking before it saved. Everything else is as in 0010.
create or replace function public.appointment_check_slot(p_org uuid, p_staff uuid, p_start timestamptz, p_end timestamptz, p_exclude uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_cfg jsonb := public.ops_config(p_org, 'appointments'); v_tz text := coalesce(v_cfg->>'timezone', 'UTC'); v_ls timestamp; v_le timestamp; v_ms int; v_me int;
begin
  if p_staff is null then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('appointment:' || p_org::text || ':' || p_staff::text, 0));
  if not exists (select 1 from public.organization_members where organization_id = p_org and user_id = p_staff) then raise exception 'The staff member must belong to this organization.' using errcode = '22023'; end if;
  if coalesce((v_cfg->>'enforce_working_hours')::boolean, true) then
    v_ls := p_start at time zone v_tz; v_le := p_end at time zone v_tz;
    v_ms := extract(hour from v_ls)::int * 60 + extract(minute from v_ls)::int; v_me := extract(hour from v_le)::int * 60 + extract(minute from v_le)::int;
    if v_ls::date <> v_le::date or not exists (select 1 from public.staff_hours h where h.organization_id = p_org and h.user_id = p_staff and h.weekday = extract(dow from v_ls)::int and h.start_minute <= v_ms and h.end_minute >= v_me) then
      raise exception 'That time is outside the staff member''s working hours.' using errcode = '22023'; end if;
  end if;
  if exists (select 1 from public.staff_time_off t where t.organization_id = p_org and t.user_id = p_staff and tstzrange(t.starts_at, t.ends_at, '[)') && tstzrange(p_start, p_end, '[)')) then
    raise exception 'The staff member is on time off then.' using errcode = '22023'; end if;
  if exists (select 1 from public.appointments a where a.organization_id = p_org and a.staff_id = p_staff and a.status in ('scheduled','confirmed') and (p_exclude is null or a.id <> p_exclude)
             and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(p_start, p_end, '[)')) then
    raise exception 'This staff member already has an appointment at that time.' using errcode = '23P01'; end if;
end $$;
