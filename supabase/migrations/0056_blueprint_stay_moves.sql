-- 0056: a blueprint move may keep the record in the same stage ("Still thinking"). It still asks its questions, writes history, adds to-dos and restarts the time limit.
-- Same checks as 0028, without the one that refused a move from a stage to itself. No data changes; existing grants are kept.
create or replace function public.blueprint_validate(p jsonb) returns void language plpgsql immutable set search_path = '' as $$
declare
  v_states text[] := '{}';
  v_tids text[] := '{}';
  s jsonb; t jsonb; sla jsonb; k text;
begin
  if p is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 80000 then
    raise exception 'Invalid blueprint definition.' using errcode = '22023'; end if;

  if jsonb_typeof(p->'states') is distinct from 'array' or jsonb_array_length(p->'states') not between 2 and 20 then
    raise exception 'A blueprint needs between 2 and 20 states.' using errcode = '22023'; end if;
  for s in select * from jsonb_array_elements(p->'states') loop
    k := case when jsonb_typeof(s) = 'string' then btrim(s #>> '{}') end;
    if k is null or char_length(k) not between 1 and 80 then raise exception 'Every state needs a name (1-80 characters).' using errcode = '22023'; end if;
    if k = any(v_states) then raise exception 'Duplicate state "%".', k using errcode = '22023'; end if;
    v_states := array_append(v_states, k);
  end loop;

  if jsonb_typeof(p->'transitions') is distinct from 'array' or jsonb_array_length(p->'transitions') not between 1 and 60 then
    raise exception 'A blueprint needs between 1 and 60 transitions.' using errcode = '22023'; end if;
  for t in select * from jsonb_array_elements(p->'transitions') loop
    if jsonb_typeof(t) is distinct from 'object' then raise exception 'Invalid transition.' using errcode = '22023'; end if;
    k := t->>'id';
    if k is null or k !~ '^[a-z0-9_-]{1,40}$' then raise exception 'Every transition needs a valid id.' using errcode = '22023'; end if;
    if k = any(v_tids) then raise exception 'Duplicate transition id "%".', k using errcode = '22023'; end if;
    v_tids := array_append(v_tids, k);
    if jsonb_typeof(t->'name') is distinct from 'string' or char_length(btrim(t->>'name')) not between 1 and 60 then
      raise exception 'Transition "%" needs a name (1-60 characters).', k using errcode = '22023'; end if;
    if not coalesce((t->>'common')::boolean, false) then
      if coalesce(t->>'from', '') <> all(v_states) then raise exception 'Transition "%" has an unknown source state.', t->>'name' using errcode = '22023'; end if;
    end if;
    if coalesce(t->>'to', '') <> all(v_states) then raise exception 'Transition "%" has an unknown target state.', t->>'name' using errcode = '22023'; end if;
  end loop;

  if p ? 'slas' then
    if jsonb_typeof(p->'slas') is distinct from 'array' or jsonb_array_length(p->'slas') > 20 then
      raise exception 'Invalid SLA rules.' using errcode = '22023'; end if;
    for sla in select * from jsonb_array_elements(p->'slas') loop
      if coalesce(sla->>'state', '') <> all(v_states) then raise exception 'SLA refers to an unknown state.' using errcode = '22023'; end if;
      if jsonb_typeof(sla->'hours') is distinct from 'number' or (sla->>'hours')::numeric < 1 or (sla->>'hours')::numeric > 720 then
        raise exception 'SLA hours must be between 1 and 720.' using errcode = '22023'; end if;
    end loop;
  end if;
end $$;
