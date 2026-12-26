-- Simple items: a price, usual taxes, and a switch for things that have no stock (services). Making a bill takes its items out of stock.
-- Additive only: product_save, stock_* and invoice_* keep their signatures and rules.
alter table public.products
  add column price numeric(18,2) check (price >= 0 and price < 1000000000000),
  add column tax_keys text[] not null default '{}' check (cardinality(tax_keys) <= 10),
  add column track_stock boolean not null default true;

create or replace view public.inventory_on_hand with (security_invoker = true) as
  select p.organization_id, p.id as product_id, p.sku, p.name, p.unit, p.active, p.low_stock_threshold, coalesce(sum(l.quantity), 0)::numeric(18,3) as on_hand,
         (p.track_stock and p.low_stock_threshold is not null and coalesce(sum(l.quantity), 0) <= p.low_stock_threshold) as low_stock,
         p.price, p.tax_keys, p.track_stock
  from public.products p left join public.stock_levels l on l.product_id = p.id and l.organization_id = p.organization_id group by p.id;

-- One form, one call. A blank code is generated, the first store is created when there is none, and an opening quantity is an ordinary, recorded stock-in.
create or replace function public.item_save(p_org uuid, p_id uuid, p_name text, p_price numeric, p_unit text, p_tax_keys text[], p_track_stock boolean, p_opening numeric, p_warn_at numeric, p_sku text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_role text := public.ops_require(p_org, 'inventory'); e public.products; v_id uuid; v_sku text := nullif(btrim(coalesce(p_sku, '')), ''); v_loc uuid; v_n integer; v_track boolean := coalesce(p_track_stock, true); v_store text := 'Main store';
begin
  if v_role is null or v_role not in ('owner','admin','manager') then raise exception 'Only owners, admins and managers can change items.' using errcode = '42501'; end if;
  if p_price is not null and (p_price < 0 or p_price >= 1000000000000 or p_price <> round(p_price, 2)) then raise exception 'Enter a price of zero or more, with at most 2 decimals.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(coalesce(p_tax_keys, '{}')) k where k is null or k !~ '^[a-z][a-z0-9_]{0,39}$') or cardinality(coalesce(p_tax_keys, '{}')) > 10 then raise exception 'Choose taxes from your list.' using errcode = '22023'; end if;
  if p_id is not null then
    select * into e from public.products where id = p_id and organization_id = p_org for update;
    if not found then raise exception 'Item not found.' using errcode = 'P0002'; end if;
    if p_opening is not null then raise exception 'Use Stock in to add more of an existing item.' using errcode = '22023'; end if;
    v_sku := coalesce(v_sku, e.sku);
  elsif v_sku is null then
    perform pg_advisory_xact_lock(hashtextextended('item_code:' || p_org::text, 0));
    select count(*) + 1 into v_n from public.products where organization_id = p_org;
    loop
      v_sku := 'ITEM-' || lpad(v_n::text, greatest(4, length(v_n::text)), '0');
      exit when not exists (select 1 from public.products where organization_id = p_org and lower(sku) = lower(v_sku));
      v_n := v_n + 1;
    end loop;
  end if;
  v_id := public.product_save(p_org, p_id, v_sku, p_name, coalesce(nullif(btrim(coalesce(p_unit, '')), ''), e.unit, 'pcs'), coalesce(e.track_batches, false),
    case when v_track then p_warn_at end, coalesce(e.active, true), null);
  update public.products set price = p_price, tax_keys = coalesce(p_tax_keys, '{}'), track_stock = v_track, updated_at = now() where id = v_id and organization_id = p_org;
  if v_track then
    select id into v_loc from public.inventory_locations where organization_id = p_org and active and public.perm_location_ok(p_org, id) order by created_at, id limit 1;
    if v_loc is null and not exists (select 1 from public.inventory_locations where organization_id = p_org and active) then
      v_n := 1;
      while exists (select 1 from public.inventory_locations where organization_id = p_org and lower(name) = lower(v_store)) loop v_n := v_n + 1; v_store := 'Main store ' || v_n; end loop;
      v_loc := public.inventory_location_save(p_org, null, v_store, true);
    end if;
    if coalesce(p_opening, 0) <> 0 then
      if v_loc is null then raise exception 'Your role cannot add stock at any location.' using errcode = '42501'; end if;
      perform public.stock_receive(p_org, v_id, v_loc, p_opening, null, null, null, null, 'Opening stock');
    end if;
  end if;
  return v_id;
end $$;

-- Runs inside invoice_issue's transaction: if an item is short, the bill is not made and no number is used.
create or replace function public.invoice_take_stock() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; l record; v_left numeric; v_have numeric; v_take numeric; v_first uuid; v_block boolean;
begin
  if coalesce((public.ops_config(new.organization_id, 'inventory')->>'enabled')::boolean, false) is not true then return null; end if;
  v_block := coalesce((public.ops_config(new.organization_id, 'inventory')->>'block_expired')::boolean, true);
  -- one fixed order for every bill, so two bills made together wait for each other instead of deadlocking
  perform 1 from public.products p where p.organization_id = new.organization_id and p.track_stock
    and p.id in (select x.product_id from public.invoice_lines x where x.invoice_id = new.id) order by p.id for no key update;
  for r in select p.id, p.name, p.unit, p.track_batches, sum(x.quantity) as qty from public.invoice_lines x join public.products p on p.id = x.product_id and p.organization_id = new.organization_id
             where x.invoice_id = new.id and p.track_stock group by p.id order by p.id loop
    v_left := r.qty; v_have := 0; v_first := null;
    for l in select w.id, coalesce((select sum(s.quantity) from public.stock_levels s left join public.stock_batches b on b.id = s.batch_id
                 where s.product_id = r.id and s.location_id = w.id and s.quantity > 0 and (not v_block or b.expiry_date is null or b.expiry_date >= current_date)), 0) as have
               from public.inventory_locations w where w.organization_id = new.organization_id and w.active and public.perm_location_ok(new.organization_id, w.id) order by w.created_at, w.id loop
      v_first := coalesce(v_first, l.id); v_have := v_have + l.have; v_take := least(v_left, l.have);
      if v_take > 0 then
        perform public.stock_consume(new.organization_id, r.id, l.id, v_take, null, 'invoice', new.id::text, 'Bill ' || new.number); v_left := v_left - v_take;
      end if;
    end loop;
    if v_left > 0 then
      if v_first is null or r.track_batches or not public.inventory_allows_negative(new.organization_id) then
        raise exception 'Not enough stock of "%". You have % %, this bill needs %.', r.name, trim_scale(v_have), r.unit, trim_scale(r.qty) using errcode = '22023'; end if;
      perform public.stock_consume(new.organization_id, r.id, v_first, v_left, null, 'invoice', new.id::text, 'Bill ' || new.number);
    end if;
  end loop;
  return null;
end $$;
create trigger invoice_take_stock_trg after update of status on public.invoices for each row when (old.status = 'draft' and new.status = 'issued') execute function public.invoice_take_stock();

revoke all on function public.item_save(uuid, uuid, text, numeric, text, text[], boolean, numeric, numeric, text), public.invoice_take_stock() from public, anon, authenticated;
grant execute on function public.item_save(uuid, uuid, text, numeric, text, text[], boolean, numeric, numeric, text) to authenticated;
