import Link from 'next/link';
import type { products } from '../../lib/operations/service';
import type { TaxConfig } from '../../lib/workspace/types';
import { money } from '../../lib/operations/format';
import { ItemEditor } from '../ItemEditor';
import { FormDialog } from '../ui/FormDialog';
import { Card } from '../ui/Card';
import { CountUp } from './CountUp';
import { MovesList, type Move } from './MovesList';
import { Delta, PairBars, RankList } from './OpsCharts';
import { stockValue } from '../../lib/operations/metrics';

type Item = Awaited<ReturnType<typeof products>>[number];
export type { Move } from './MovesList';
export type StockMetrics = { flow: { key: string; label: string; in: number; out: number }[]; sellers?: { productId: string; sold: number; change: number | null }[] };
const out = (p: Item) => p.active && p.track_stock && Number(p.on_hand) <= 0, low = (p: Item) => p.active && p.track_stock && !out(p) && p.low_stock;

/** What the stock is worth, three numbers that also filter the table, how things moved, then every item. */
export function StockView({ items, moves, show, manage, currency, taxes, metrics }: { items: Item[]; moves: Move[]; metrics?: StockMetrics; show?: string; manage: boolean; currency: string; taxes: TaxConfig[] }) {
  const rows = items.filter(p => show === 'low' ? low(p) : show === 'out' ? out(p) : true), pick = show === 'low' || show === 'out' ? show : '';
  const tile = (key: string, label: string, n: number, note: string, tone = '') => <Link className="num-tile" href={`/work/inventory${key ? `?show=${key}` : ''}`} aria-current={pick === key ? 'true' : undefined}><span className="nt-l">{label}</span><strong className={n > 0 ? tone : undefined}><CountUp value={n} /></strong><small>{note}</small></Link>;
  const lows = items.filter(low).length, outs = items.filter(out).length;
  const worth = stockValue(items), names = new Map(items.map(p => [p.product_id, p]));
  return <div className="stack">
    <div className="num-tiles"><div className="num-tile"><span className="nt-l">Stock value</span><strong><CountUp value={worth.value} currency={currency} /></strong><small>{worth.unpriced > 0 ? `At selling price, ${worth.unpriced} without a price` : 'At selling price'}</small></div>{tile('', 'Items', items.filter(p => p.active).length, 'Everything you keep')}{tile('low', 'Running low', lows, lows ? 'Order these soon' : 'Nothing is low', 'warn-text')}{tile('out', 'Finished', outs, outs ? 'None left' : 'Nothing has run out', 'danger-text')}</div>
    {metrics && !pick && items.length > 0 && <div className={metrics.sellers ? 'ops-duo' : 'stack'}>
      <Card title="In and out, last 14 days">{metrics.flow.some(d => d.in || d.out) ? <PairBars data={metrics.flow.map(d => ({ key: d.key, label: d.label, a: d.in, b: d.out }))} a="In" b="Out" format={{}} every={3} /> : <p className="muted">Nothing moved in the last 14 days. Stock in and bills will show here.</p>}</Card>
      {metrics.sellers && <Card title="Selling most, last 30 days"><RankList empty="Nothing billed in the last 30 days." rows={metrics.sellers.map(x => { const p = names.get(x.productId); return { key: x.productId, name: <Link href={`/work/inventory/${x.productId}`}>{p?.name ?? 'Item'}</Link>, note: <Delta value={x.change} than="vs the 30 days before" />, value: x.sold, text: `${x.sold} ${p?.unit ?? ''}` }; })} /></Card>}
    </div>}
    <div className="home"><section className="lt-card">
      <div className="table-wrap" role="region" aria-label="Stock on hand" tabIndex={0}><table className="stock-table"><thead><tr><th scope="col">Item</th><th scope="col" className="right">Price</th><th scope="col" className="right">In stock</th><th scope="col">Status</th>{manage && <th scope="col"><span className="sr-only">Change</span></th>}</tr></thead>
        <tbody>{rows.map(p => <tr key={p.product_id}><td><Link className="cell-link" href={`/work/inventory/${p.product_id}`}><strong>{p.name}</strong></Link><small className="muted">{p.sku}</small></td><td className="right">{p.price == null ? <span className="muted">Not set</span> : money(p.price, currency)}</td><td className="right">{p.track_stock ? <><strong>{p.on_hand}</strong> {p.unit}</> : <span className="muted">-</span>}</td>
          <td>{!p.active ? <span className="badge">Not used</span> : !p.track_stock ? <span className="badge">Service</span> : out(p) ? <span className="badge late">Finished</span> : p.low_stock ? <span className="badge warn">Low</span> : <span className="badge ok">In stock</span>}</td>
          {manage && <td className="right"><FormDialog label="Edit" title={`Edit ${p.name}`} primary={false}><ItemEditor taxes={taxes} item={{ id: p.product_id, name: p.name, sku: p.sku, unit: p.unit, price: p.price == null ? '' : String(p.price), taxKeys: (p.tax_keys ?? []).filter(k => taxes.some(t => t.key === k)), trackStock: p.track_stock, warnAt: p.low_stock_threshold == null ? '' : String(p.low_stock_threshold) }} /></FormDialog></td>}</tr>)}</tbody></table>
        {rows.length === 0 && <p className="empty">{items.length === 0 ? `No items yet. ${manage ? 'Press Add item to start.' : 'A manager can add items.'}` : 'Nothing here. That is good news.'}</p>}</div></section>
      <Card title="Latest ins and outs" action={moves.length > 0 ? <Link href="/work/inventory?tab=movements">See all</Link> : undefined}>
        <MovesList moves={moves} /></Card></div>
  </div>;
}
