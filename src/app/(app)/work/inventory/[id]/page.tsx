import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { locations, movementsOf, movesSince, products, stockLevels } from '../../../../../lib/operations/service';
import { opsManage } from '../../../../../lib/operations/ops';
import { addDays, dayKey, itemTrend } from '../../../../../lib/operations/metrics';
import { OpsGate } from '../../../../../components/OpsGate';
import { ItemEditor } from '../../../../../components/ItemEditor';
import { ItemView } from '../../../../../components/ops/ItemView';
import type { OpField } from '../../../../../components/OpForm';
import { FormDialog } from '../../../../../components/ui/FormDialog';
import { OpDialog } from '../../../../../components/ui/OpDialog';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export default async function Item({ params }: { params: Promise<{ id: string }> }) {
  const s = await getWorkspaceState(), { id } = await params; if (s.status !== 'ready') return null; if (!UUID.test(id)) notFound();
  return <OpsGate module="inventory" config={s.config} role={s.role}>{await Body(s, id)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, id: string) {
  const db = await supabaseServer(), org = s.organizationId, now = new Date(), zone = s.config.operations?.appointments?.timezone ?? 'Asia/Kolkata', manage = opsManage(s.role);
  const [prods, locs, levels, recent, history] = await Promise.all([products(db, org), locations(db, org), stockLevels(db, org), movesSince(db, org, addDays(dayKey(now, zone), -31), id), movementsOf(db, org, id)]);
  const p = prods.find(x => x.product_id === id); if (!p) notFound();
  const taxes = s.config.operations?.billing?.taxes ?? [], currency = s.config.operations?.billing?.currency ?? 'INR', where = new Map<string, number>();
  for (const l of levels) if (l.product_id === id && Number(l.quantity) !== 0) where.set(l.location_id, (where.get(l.location_id) ?? 0) + Number(l.quantity));
  const fields: OpField[] = [{ name: 'p_location', label: 'Location', type: 'select', required: true, options: locs.filter(l => l.active).map(l => [l.id, l.name]) }, { name: 'p_qty', label: 'Quantity', type: 'number', required: true, step: '0.001' }];
  const note: OpField = { name: 'p_reason', label: 'Note' }, move = p.active && p.track_stock && fields[0]!.options!.length > 0;
  return <ItemView currency={currency} printHref={`/work/inventory/labels?item=${id}`}
    item={{ name: p.name, sku: p.sku, unit: p.unit, price: p.price == null ? null : String(p.price), onHand: Number(p.on_hand), low: !!p.low_stock, tracked: p.track_stock, active: p.active, warnAt: p.low_stock_threshold == null ? null : String(p.low_stock_threshold) }}
    trend={itemTrend(recent, Number(p.on_hand), zone, now)} places={[...where].map(([l, quantity]) => ({ name: locs.find(x => x.id === l)?.name ?? 'Place', quantity }))}
    moves={history.map(m => ({ id: m.seq, product: locs.find(l => l.id === m.location_id)?.name ?? p.name, delta: Number(m.quantity_delta), kind: m.kind, note: m.reason ?? m.purchase_reference, at: m.created_at }))}
    actions={<>{manage && <FormDialog label="Edit" title={`Edit ${p.name}`} primary={false}><ItemEditor taxes={taxes} item={{ id, name: p.name, sku: p.sku, unit: p.unit, price: p.price == null ? '' : String(p.price), taxKeys: (p.tax_keys ?? []).filter(k => taxes.some(t => t.key === k)), trackStock: p.track_stock, warnAt: p.low_stock_threshold == null ? '' : String(p.low_stock_threshold) }} /></FormDialog>}
      {move && <OpDialog label="Stock out" title={`Stock out: ${p.name}`} fn="stock_consume" fixed={{ p_product: id, p_ref_type: null, p_ref_id: null }} fields={[...fields, note]} submit="Use stock" message="Stock used." />}
      {move && manage && <OpDialog label="Stock in" title={`Stock in: ${p.name}`} fn="stock_receive" fixed={{ p_product: id }} fields={[...fields, { name: 'p_lot', label: 'Lot code (if tracked)' }, { name: 'p_expiry', label: 'Expiry date', type: 'date' }, note]} submit="Receive" message="Stock received." />}</>} />;
}
