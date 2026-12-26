import Link from 'next/link';
import type { products } from '../../lib/operations/service';
import { Card } from '../ui/Card';
import { LocalTime } from '../ui/LocalTime';

type Item = Awaited<ReturnType<typeof products>>[number];
export type Move = { id: number; product: string; delta: number; kind: string; note: string | null; at: string };
const out = (p: Item) => p.active && Number(p.on_hand) <= 0, low = (p: Item) => p.active && !out(p) && p.low_stock;
const KIND: Record<string, string> = { receipt: 'Stock in', consumption: 'Used', adjustment: 'Count corrected', transfer_in: 'Moved in', transfer_out: 'Moved out' };

/** Three numbers that also filter the table, every item, and the latest ins and outs beside it. */
export function StockView({ items, moves, show, manage }: { items: Item[]; moves: Move[]; show?: string; manage: boolean }) {
  const rows = items.filter(p => show === 'low' ? low(p) : show === 'out' ? out(p) : true), pick = show === 'low' || show === 'out' ? show : '';
  const tile = (key: string, label: string, n: number, note: string, tone = '') => <Link className="num-tile" href={`/work/inventory${key ? `?show=${key}` : ''}`} aria-current={pick === key ? 'true' : undefined}><span className="nt-l">{label}</span><strong className={n > 0 ? tone : undefined}>{n}</strong><small>{note}</small></Link>;
  const lows = items.filter(low).length, outs = items.filter(out).length;
  return <div className="stack">
    <div className="num-tiles three">{tile('', 'Items', items.filter(p => p.active).length, 'Everything you keep')}{tile('low', 'Running low', lows, lows ? 'Order these soon' : 'Nothing is low', 'warn-text')}{tile('out', 'Finished', outs, outs ? 'None left' : 'Nothing has run out', 'danger-text')}</div>
    <div className="home"><section className="lt-card">
      <div className="table-wrap" role="region" aria-label="Stock on hand" tabIndex={0}><table className="stock-table"><thead><tr><th scope="col">Item</th><th scope="col" className="right">In stock</th><th scope="col" className="right">Warn at</th><th scope="col">Status</th></tr></thead>
        <tbody>{rows.map(p => <tr key={p.product_id}><td><strong>{p.name}</strong><small className="muted">{p.sku}</small></td><td className="right"><strong>{p.on_hand}</strong> {p.unit}</td><td className="right">{p.low_stock_threshold ?? <span className="muted">Not set</span>}</td>
          <td>{!p.active ? <span className="badge">Not used</span> : out(p) ? <span className="badge late">Finished</span> : p.low_stock ? <span className="badge warn">Low</span> : <span className="badge ok">In stock</span>}</td></tr>)}</tbody></table>
        {rows.length === 0 && <p className="empty">{items.length === 0 ? `No items yet. ${manage ? 'Add them under Products and setup.' : 'A manager can add items.'}` : 'Nothing here. That is good news.'}</p>}</div></section>
      <Card title="Latest ins and outs" action={moves.length > 0 ? <Link href="/work/inventory?tab=movements">See all</Link> : undefined}>
        {moves.length === 0 ? <p className="muted">Nothing has moved yet.</p> : <ul className="moves-list">{moves.map(m => <li key={m.id}><b className={m.delta < 0 ? 'danger-text' : 'success-text'}>{m.delta > 0 ? '+' : ''}{m.delta}</b><span><strong>{m.product}</strong><small className="muted">{KIND[m.kind] ?? 'Changed'}{m.note ? `, ${m.note}` : ''}</small></span><small className="muted"><LocalTime iso={m.at} /></small></li>)}</ul>}</Card></div>
  </div>;
}
