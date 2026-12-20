-- Replace credentials, sender selection and template together. A conflicting sender rolls back the entire change.
create or replace function public.integration_connect_whatsapp(
  p_org uuid, p_config jsonb, p_ciphertext text, p_version integer, p_display text, p_enable boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  conn uuid;
  asset uuid;
  phone text := p_config->>'phone_number_id';
begin
  perform public.integration_admin(p_org);
  if coalesce(p_config->>'provider', '') not in ('meta_cloud','interakt')
     or coalesce(p_config->>'template_name', '') = '' or coalesce(p_config->>'template_language','') = ''
     or (p_config->>'provider' = 'meta_cloud' and coalesce(phone,'') !~ '^[0-9]{5,30}$')
     or (p_config ? 'default_country_code' and p_config->>'default_country_code' is null)
  then raise exception 'Invalid WhatsApp settings.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('integ-create:' || p_org::text));
  select id into conn from public.integration_connections where organization_id=p_org and provider='whatsapp' for update;
  if conn is null then
    conn := (public.integration_create_connection(p_org,'whatsapp','WhatsApp','{}'::jsonb)->>'id')::uuid;
  end if;
  update public.integration_connections set config='{}'::jsonb where id=conn;
  perform public.integration_set_config(p_org,conn,p_config);
  perform public.integration_store_credentials(p_org,conn,p_ciphertext,null,p_version);
  update public.integration_assets set selected=false where connection_id=conn and kind='phone_number';
  if p_config->>'provider' = 'meta_cloud' then
    perform public.integration_upsert_assets(p_org,conn,jsonb_build_array(jsonb_build_object('kind','phone_number','external_id',phone,'name',p_display)));
    select id into asset from public.integration_assets where connection_id=conn and kind='phone_number' and external_id=phone;
    perform public.integration_select_asset(p_org,conn,asset,true);
  end if;
  if p_enable then
    perform public.integration_set_status(p_org,conn,'connected',null);
  else
    perform public.integration_set_status(p_org,conn,'setup_required','Confirm credentials before enabling messages.');
  end if;
end $$;
revoke all on function public.integration_connect_whatsapp(uuid,jsonb,text,integer,text,boolean) from public, anon, service_role;
grant execute on function public.integration_connect_whatsapp(uuid,jsonb,text,integer,text,boolean) to authenticated;
