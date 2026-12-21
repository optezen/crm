import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { batches, locations, movements, productDetails, productFlags, products, stockLevels, suppliers } from '../../../../lib/operations/service';
import { opsManage } from '../../../../lib/operations/ops';
import { OpsGate } from '../../../../components/OpsGate';
import { Card } from '../../../../components/ui/Card';
import { Notice } from '../../../../components/ui/Notice';
import { LocalTime } from '../../../../components/ui/LocalTime';
import { type OpField } from '../../../../components/OpForm';
import { ProductEditor } from '../../../../components/ProductEditor';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { OpDialog } from '../../../../components/ui/OpDialog';
import { FormDialog } from '../../../../components/ui/FormDialog';

export default async function Inventory({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const s = await getWorkspaceState(); const { tab = 'stock' } = await searchParams; if (s.status !== 'ready') return null;
  return <OpsGate module="inventory" config={s.config} role={s.role}>{await Body(s, tab)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, tab: string) {
  const db = await supabaseServer(), org = s.organizationId, cfg = s.config.operations?.inventory ?? { enabled: true }, manage = opsManage(s.role);
  const [locs, sups, prods, levels, lots, moves, flags, details] = await Promise.all([locations(db, org), suppliers(db, org), products(db, org), stockLevels(db, org), batches(db, org), movements(db, org), productFlags(db, org), productDetails(db, org)]);
  const customFields = s.config.operations?.inventory?.fields ?? [];
  const pname = new Map(prods.map(p => [p.product_id, `${p.name} (${p.sku})`])), lname = new Map(locs.map(l => [l.id, l.name])), lot = new Map(lots.map(b => [b.id, b]));
  const activeProds = prods.filter(p => p.active), activeLocs = locs.filter(l => l.active);
  const prodOpts: [string, string][] = activeProds.map(p => [p.product_id, `${p.name} (${p.sku})`]), locOpts: [string, string][] = activeLocs.map(l => [l.id, l.name]);
  const lotOpts: [string, string][] = lots.map(b => [b.id, `${pname.get(b.product_id) ?? ''}, lot ${b.lot_code}${b.expiry_date ? `, expires ${b.expiry_date}` : ''}`]);
  const f = (...x: OpField[]) => x;
  const low = prods.filter(p => p.active && p.low_stock);
  const ready = prodOpts.length > 0 && locOpts.length > 0; const none = <span className="muted">-</span>;
  const product: OpField = { name: 'p_product', label: 'Product', type: 'select', required: true, options: prodOpts }, qty: OpField = { name: 'p_qty', label: 'Quantity', type: 'number', required: true, step: '0.001' };
  const tabs: [string, string][] = [['stock', 'Stock'], ['locations', 'By location'], ['movements', 'Movements'], ...(manage ? [['setup', 'Products and setup'] as [string, string]] : [])]; const view = tabs.some(([k]) => k === tab) ? tab : 'stock';
  return <div className="stack">
    <PageHeader title="Inventory" actions={ready && <>
      {manage && <><OpDialog label="Transfer" title="Transfer between locations" fn="stock_transfer" fields={f(product, { name: 'p_from', label: 'From', type: 'select', required: true, options: locOpts }, { name: 'p_to', label: 'To', type: 'select', required: true, options: locOpts }, { name: 'p_batch', label: 'Lot (if tracked)', type: 'select', options: lotOpts }, qty, { name: 'p_reason', label: 'Note' })} submit="Transfer" message="Transferred." />
        <OpDialog label="Adjust" title="Adjust stock" note="Enter the quantity you counted. The difference is recorded." fn="stock_adjust" fields={f(product, { name: 'p_location', label: 'Location', type: 'select', required: true, options: locOpts }, { name: 'p_batch', label: 'Lot (if tracked)', type: 'select', options: lotOpts }, { name: 'p_counted', label: 'Counted quantity', type: 'number', required: true, step: '0.001' }, { name: 'p_reason', label: 'Reason', required: true })} submit="Adjust" message="Stock adjusted." />
        <OpDialog label="Receive" title="Receive stock" fn="stock_receive" fields={f(product, { name: 'p_location', label: 'Location', type: 'select', required: true, options: locOpts }, qty, { name: 'p_lot', label: 'Lot code (if tracked)' }, { name: 'p_expiry', label: 'Expiry date', type: 'date' }, { name: 'p_supplier', label: 'Supplier', type: 'select', options: sups.filter(x => x.active).map(x => [x.id, x.name]) }, { name: 'p_purchase_ref', label: 'Purchase reference' }, { name: 'p_reason', label: 'Note' })} submit="Receive" message="Stock received." /></>}
      <OpDialog label="Use stock" primary note="Tracked products are taken from the lot that expires first." fn="stock_consume" fixed={{ p_ref_type: null, p_ref_id: null }} fields={f(product, { name: 'p_location', label: 'Location', type: 'select', required: true, options: locOpts }, qty, { name: 'p_batch', label: 'Specific lot (optional)', type: 'select', options: lotOpts }, { name: 'p_reason', label: 'Note' })} submit="Use stock" message="Stock used." /></>} />
    {low.length > 0 && <Notice title={`${low.length} ${low.length === 1 ? 'product is' : 'products are'} low on stock`}>{low.map(p => `${p.name}: ${p.on_hand} ${p.unit} left`).join('. ')}</Notice>}
    <nav className="tabs" aria-label="Inventory views">{tabs.map(([k, l]) => <Link key={k} href={`/work/inventory${k === 'stock' ? '' : `?tab=${k}`}`} aria-current={k === view ? 'page' : undefined}>{l}</Link>)}</nav>
    {view === 'stock' && <div className="table-wrap" role="region" aria-label="Stock on hand" tabIndex={0}><table><thead><tr><th scope="col">Product</th><th scope="col">SKU</th><th scope="col">Status</th><th scope="col" className="right">On hand</th><th scope="col" className="right">Low-stock level</th></tr></thead>
      <tbody>{prods.map(p => <tr key={p.product_id}><td><strong>{p.name}</strong></td><td className="muted">{p.sku}</td><td>{!p.active ? <span className="badge">Inactive</span> : p.low_stock ? <span className="badge late">Low</span> : Number(p.on_hand) > 0 ? <span className="badge ok">In stock</span> : <span className="badge warn">None</span>}</td><td className="right">{p.on_hand} {p.unit}</td><td className="right">{p.low_stock_threshold ?? none}</td></tr>)}</tbody></table>{prods.length === 0 && <p className="empty">No products yet. {manage ? 'Add them under Products and setup.' : 'A manager can add products.'}</p>}</div>}
    {view === 'locations' && <div className="table-wrap" role="region" aria-label="Stock by location" tabIndex={0}><table><thead><tr><th scope="col">Product</th><th scope="col">Location</th><th scope="col">Lot</th><th scope="col">Expiry</th><th scope="col" className="right">Quantity</th></tr></thead>
      <tbody>{levels.map((l, i) => <tr key={i}><td>{pname.get(l.product_id)}</td><td>{lname.get(l.location_id)}</td><td>{(l.batch_id && lot.get(l.batch_id)?.lot_code) || none}</td><td>{(l.batch_id && lot.get(l.batch_id)?.expiry_date) || none}</td><td className="right">{l.quantity}</td></tr>)}</tbody></table>{levels.length === 0 && <p className="empty">No stock yet.</p>}</div>}
    {view === 'movements' && <div className="table-wrap" role="region" aria-label="Stock ledger" tabIndex={0}><table><thead><tr><th scope="col">When</th><th scope="col">Type</th><th scope="col">Product</th><th scope="col">Location</th><th scope="col">Note</th><th scope="col" className="right">Change</th><th scope="col" className="right">Balance</th></tr></thead>
      <tbody>{moves.map(m => <tr key={m.seq}><td><LocalTime iso={m.created_at} /></td><td>{(m.kind[0] ?? '').toUpperCase() + m.kind.slice(1).replace('_', ' ')}</td><td>{pname.get(m.product_id)}</td><td>{lname.get(m.location_id)}</td><td className="muted">{m.reason ?? m.purchase_reference ?? ''}</td><td className="right">{m.quantity_delta}</td><td className="right">{m.balance_after}</td></tr>)}</tbody></table>{moves.length === 0 && <p className="empty">No movements yet.</p>}</div>}
    {view === 'setup' && <div className="stack">
      <Card title="Products" action={<FormDialog label="New product" title="New product"><ProductEditor fields={customFields} batchesAllowed={cfg.track_batches === true} /></FormDialog>}>
        {details.length === 0 ? <p className="muted">No products yet.</p> : details.map(p => <div className="listrow" key={p.id}><div className="row"><strong>{p.name}</strong><span className="muted">{p.sku}</span>{!p.active && <span className="badge">Inactive</span>}</div><FormDialog label="Edit" title={`Edit ${p.name}`} primary={false}><ProductEditor key={`${p.id}-${JSON.stringify(p.custom)}-${p.name}`} product={p} fields={customFields} batchesAllowed={cfg.track_batches === true} /></FormDialog></div>)}</Card>
      <div className="grid">
        <Card title="Locations" action={<OpDialog label="New location" fn="inventory_location_save" fixed={{ p_id: null, p_active: true }} fields={f({ name: 'p_name', label: 'Location name', required: true })} submit="Add location" message="Location added." />}>{locs.length === 0 ? <p className="muted">No locations yet.</p> : <ul className="list">{locs.map(l => <li key={l.id}>{l.name}{!l.active && <span className="muted"> (inactive)</span>}</li>)}</ul>}</Card>
        <Card title="Suppliers" action={<OpDialog label="New supplier" fn="supplier_save" fixed={{ p_id: null, p_active: true }} fields={f({ name: 'p_name', label: 'Supplier name', required: true }, { name: 'p_reference', label: 'Account or reference' }, { name: 'p_notes', label: 'Notes' })} submit="Add supplier" message="Supplier added." />}>{sups.length === 0 ? <p className="muted">No suppliers yet.</p> : <ul className="list">{sups.map(x => <li key={x.id}>{x.name}{!x.active && <span className="muted"> (inactive)</span>}</li>)}</ul>}</Card>
      </div></div>}
  </div>;
}
