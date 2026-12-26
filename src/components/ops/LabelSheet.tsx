'use client';
import { useState } from 'react';
import { money } from '../../lib/operations/format';
import { PageHeader } from '../ui/PageHeader';
import { QrCode } from './QrCode';

type Item = { id: string; name: string; sku: string; price: string | null };
const MOST = 60;
/** Choose items and how many of each, see the sheet, print it. */
export function LabelSheet({ items, currency, start }: { items: Item[]; currency: string; start?: string }) {
  const [count, setCount] = useState<Record<string, number>>(() => Object.fromEntries(items.map(i => [i.id, start ? (i.id === start ? 12 : 0) : 0])));
  const [prices, setPrices] = useState(true), [find, setFind] = useState('');
  const put = (id: string, n: number) => setCount(c => ({ ...c, [id]: Math.max(0, Math.min(MOST, Math.floor(n) || 0)) }));
  const labels = items.flatMap(i => Array.from({ length: count[i.id] ?? 0 }, (_, n) => ({ ...i, key: `${i.id}-${n}` }))), q = find.trim().toLowerCase();
  const seen = items.filter(i => !q || i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q));
  return <div className="stack labels">
    <PageHeader back={{ href: '/work/inventory', label: 'Stock' }} title="QR labels" description="Choose how many of each, then print on A4 paper or sticker sheets." actions={<button type="button" className="btn primary" disabled={labels.length === 0} onClick={() => window.print()}>Print {labels.length > 0 ? labels.length : ''} {labels.length === 1 ? 'label' : 'labels'}</button>} />
    <div className="labels-grid"><section className="card labels-pick" aria-label="Items">
      <input className="input" type="search" aria-label="Find an item" placeholder="Find an item" value={find} onChange={e => setFind(e.target.value)} />
      <div className="row"><button type="button" className="btn sm" onClick={() => setCount(Object.fromEntries(items.map(i => [i.id, 1])))}>One of each</button><button type="button" className="btn sm quiet" onClick={() => setCount({})}>Clear</button><label className="check"><input type="checkbox" checked={prices} onChange={e => setPrices(e.target.checked)} /> Show price</label></div>
      <ul className="item-rows">{seen.map(i => <li key={i.id}><span><strong>{i.name}</strong><small className="muted">{i.sku}</small></span><span className="qty-step"><button type="button" className="btn sm" aria-label={`One less ${i.name}`} disabled={!count[i.id]} onClick={() => put(i.id, (count[i.id] ?? 0) - 1)}>-</button><input className="input num" type="number" min={0} max={MOST} aria-label={`Labels for ${i.name}`} value={count[i.id] ?? 0} onChange={e => put(i.id, Number(e.target.value))} /><button type="button" className="btn sm" aria-label={`One more ${i.name}`} onClick={() => put(i.id, (count[i.id] ?? 0) + 1)}>+</button></span></li>)}</ul>
      {seen.length === 0 && <p className="muted">{items.length === 0 ? 'Add an item first.' : 'No item matches.'}</p>}
    </section>
    {labels.length === 0 ? <section className="card empty-state"><strong>No labels yet</strong>Press + beside an item to see its label here.</section>
      : <section className="label-sheet" aria-label="Label preview">{labels.map(l => <div className="label" key={l.key}><QrCode value={l.sku} label={`QR code for ${l.name}`} /><div><strong>{l.name}</strong><small>{l.sku}</small>{prices && l.price != null && <b>{money(l.price, currency)}</b>}</div></div>)}</section>}</div>
  </div>;
}
