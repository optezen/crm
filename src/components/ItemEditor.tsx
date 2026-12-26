'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { callOps } from '../app/(app)/work/ops-actions';
import type { TaxConfig } from '../lib/workspace/types';

export type ItemValues = { id: string; name: string; sku: string; unit: string; price: string; taxKeys: string[]; trackStock: boolean; warnAt: string };

/** The short item form: a name and a price are enough. The code, the first store and the opening count are handled in one database call. */
export function ItemEditor({ item, taxes }: { item?: ItemValues; taxes: TaxConfig[] }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const blank = { name: '', sku: '', unit: 'pcs', price: '', taxKeys: [] as string[], trackStock: true, warnAt: '', opening: '' };
  const [v, setV] = useState({ ...blank, ...item }); const set = (p: Partial<typeof v>) => { setV({ ...v, ...p }); setMsg(undefined); }; const k = item?.id ?? 'new';
  const save = () => start(async () => {
    const r = await callOps('item_save', { p_id: item?.id ?? null, p_name: v.name, p_price: v.price.trim() || null, p_unit: v.unit, p_tax_keys: v.taxKeys, p_track_stock: v.trackStock, p_opening: item || !v.trackStock ? null : v.opening.trim() || null, p_warn_at: v.trackStock ? v.warnAt.trim() || null : null, p_sku: v.sku.trim() || null }, item ? 'Saved.' : `${v.name.trim()} added. You can add another.`);
    setMsg({ ok: r.ok, text: r.ok ? r.message : r.error }); if (r.ok) { if (!item) setV({ ...blank, unit: v.unit, taxKeys: v.taxKeys, trackStock: v.trackStock }); router.refresh(); }
  });
  return <form className="stack" onSubmit={e => { e.preventDefault(); save(); }}>
    <div className="field"><label htmlFor={`it-n-${k}`}>Name</label><input id={`it-n-${k}`} className="input" required maxLength={120} value={v.name} onChange={e => set({ name: e.target.value })} /></div>
    <div className="pair">
      <div className="field"><label htmlFor={`it-p-${k}`}>Price</label><input id={`it-p-${k}`} className="input" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" title="A number, like 250 or 99.50" value={v.price} onChange={e => set({ price: e.target.value })} /></div>
      {v.trackStock && !item && <div className="field"><label htmlFor={`it-o-${k}`}>How many do you have?</label><input id={`it-o-${k}`} className="input" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,3})?" title="A number, like 10" value={v.opening} onChange={e => set({ opening: e.target.value })} /></div>}</div>
    <label className="row check-row"><input type="checkbox" checked={!v.trackStock} onChange={e => set({ trackStock: !e.target.checked })} /> This is a service, no stock to count</label>
    <details className="more"><summary>More options</summary><div className="stack">
      <div className="pair">
        <div className="field"><label htmlFor={`it-u-${k}`}>Unit</label><input id={`it-u-${k}`} className="input" maxLength={16} value={v.unit} onChange={e => set({ unit: e.target.value })} /></div>
        {v.trackStock && <div className="field"><label htmlFor={`it-w-${k}`}>Warn me when only this many are left</label><input id={`it-w-${k}`} className="input" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,3})?" title="A number, like 5" value={v.warnAt} onChange={e => set({ warnAt: e.target.value })} /></div>}
        <div className="field"><label htmlFor={`it-s-${k}`}>Item code</label><input id={`it-s-${k}`} className="input" maxLength={40} pattern="[A-Za-z0-9._\-]+" title="Letters, numbers, dots and dashes" placeholder="Made for you" value={v.sku} onChange={e => set({ sku: e.target.value })} /></div></div>
      {taxes.length > 0 && <fieldset className="tax-set"><legend>Tax on this item</legend>{taxes.map(t => <label key={t.key} className="row check-row"><input type="checkbox" checked={v.taxKeys.includes(t.key)} onChange={e => set({ taxKeys: e.target.checked ? [...v.taxKeys, t.key] : v.taxKeys.filter(x => x !== t.key) })} /> {t.name} ({t.rate}%)</label>)}</fieldset>}</div></details>
    <div className="row"><button className="btn primary" disabled={pending}>{pending ? 'Saving…' : item ? 'Save item' : 'Add item'}</button>{msg && <span role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ok' : 'err'}>{msg.text}</span>}</div></form>;
}
