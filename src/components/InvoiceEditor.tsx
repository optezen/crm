'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { callOps } from '../app/(app)/work/ops-actions';
import { billTotal } from '../lib/operations/bill-total';
import { money } from '../lib/operations/format';
import type { TaxConfig } from '../lib/workspace/types';
import { ScanItem } from './ops/ScanItem';

export type EditorLine = { product_id: string; description: string; quantity: string; unit_price: string; discount_type: '' | 'percent' | 'amount'; discount_value: string; tax_keys: string[] };
export type BillItem = { id: string; name: string; sku?: string; price: string | null; unit: string; taxKeys: string[]; left: number | null };
const blankLine = (): EditorLine => ({ product_id: '', description: '', quantity: '1', unit_price: '', discount_type: '', discount_value: '', tax_keys: [] });

/** Bill editor. It sends quantities, prices, discounts, item ids and tax KEYS only; the total here is a preview and every saved amount is computed by the database. */
export function InvoiceEditor({ id: givenId, initial, taxes, leads, items = [] }: { id: string | null; initial: { leadId: string; currency: string; dueDate: string; notes: string; lines: EditorLine[] }; taxes: TaxConfig[]; leads: { id: string; name: string }[]; items?: BillItem[] }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  // a new bill keeps the id of its first save, so a second try updates that draft instead of making another
  const [id, setId] = useState(givenId);
  const [lead, setLead] = useState(initial.leadId), [currency, setCurrency] = useState(initial.currency), [due, setDue] = useState(initial.dueDate), [notes, setNotes] = useState(initial.notes), [lines, setLines] = useState<EditorLine[]>(initial.lines.length ? initial.lines : [blankLine()]);
  /** A scanned item adds one more to its line, or starts a line. */
  const scan = (id: string) => setLines(now => {
    const it = items.find(x => x.id === id), at = now.findIndex(l => l.product_id === id); if (!it) return now;
    if (at >= 0) return now.map((l, j) => (j === at ? { ...l, quantity: String((Number(l.quantity) || 0) + 1) } : l));
    const line = { ...blankLine(), product_id: it.id, description: it.name, unit_price: it.price ?? '', tax_keys: it.taxKeys.filter(k => taxes.some(t => t.key === k)) };
    const free = now.findIndex(l => !l.product_id && !l.description && !l.unit_price);
    return free >= 0 ? now.map((l, j) => (j === free ? line : l)) : now.length >= 100 ? now : [...now, line];
  });
  const set = (i: number, p: Partial<EditorLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const pick = (i: number, value: string) => { const it = items.find(x => x.id === value); const own = lines[i]?.product_id ? { description: '', unit_price: '', tax_keys: [] } : {};
    set(i, it ? { product_id: it.id, description: it.name, unit_price: it.price ?? '', tax_keys: it.taxKeys.filter(k => taxes.some(t => t.key === k)) } : { product_id: '', ...own }); };
  const sum = billTotal(lines, taxes);
  const save = (make: boolean) => {
    if (make && !confirm('Make this bill? It gets a number and can no longer be changed.')) return;
    start(async () => {
      const payload = lines.map(l => ({ description: l.description, quantity: l.quantity.trim(), unit_price: l.unit_price.trim(), ...(l.product_id ? { product_id: l.product_id } : {}), ...(l.discount_type ? { discount_type: l.discount_type, discount_value: l.discount_value.trim() } : {}), tax_keys: l.tax_keys }));
      const r = await callOps('invoice_save_draft', { p_id: id, p_lead: lead || null, p_contact: null, p_currency: currency || null, p_due_date: due || null, p_notes: notes || null, p_lines: payload }, 'Draft saved.');
      if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
      const saved = id ?? (typeof r.data === 'string' ? r.data : null); setId(saved);
      if (make && saved) { const m = await callOps('invoice_issue', { p_id: saved }, 'Bill made.'); if (!m.ok) { setMsg({ ok: false, text: `${m.error} Your draft is saved.` }); return; } setMsg({ ok: true, text: m.message }); }
      else setMsg({ ok: true, text: r.message });
      if (!givenId && saved) router.push(`/work/billing/${saved}`); else router.refresh();
    });
  };
  return <div className="stack" style={{ gap: 16 }}>
    <div className="field"><label htmlFor="inv-lead">Customer</label><select id="inv-lead" className="input" value={lead} onChange={e => setLead(e.target.value)}><option value="">No customer</option>{leads.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
    {lines.map((l, i) => { const it = items.find(x => x.id === l.product_id), gone = l.product_id && !it, short = it?.left != null && Number(l.quantity) > it.left; return <div key={i} className="bill-line">
      <div className="bill-line-main">
        <div className="field bl-what">{items.length > 0 && <><label htmlFor={`l-i-${i}`}>Item</label><select id={`l-i-${i}`} className="input" value={l.product_id} onChange={e => pick(i, e.target.value)}><option value="">Type it myself</option>{gone && <option value={l.product_id}>{l.description}</option>}{items.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></>}
          {(!l.product_id || (it && l.description !== it.name)) && <><label htmlFor={`l-d-${i}`} className={items.length > 0 ? 'sr-only' : undefined}>Description</label><input id={`l-d-${i}`} className="input" maxLength={200} placeholder="What is this for?" value={l.description} onChange={e => set(i, { description: e.target.value })} /></>}</div>
        <div className="field bl-qty"><label htmlFor={`l-q-${i}`}>Quantity</label><input id={`l-q-${i}`} className="input" inputMode="decimal" value={l.quantity} onChange={e => set(i, { quantity: e.target.value })} /></div>
        <div className="field bl-price"><label htmlFor={`l-p-${i}`}>Price</label><input id={`l-p-${i}`} className="input" inputMode="decimal" value={l.unit_price} onChange={e => set(i, { unit_price: e.target.value })} /></div></div>
      {short && <p className="err">Only {it.left} {it.unit} in stock.</p>}
      <div className="row line-opts">
        {taxes.map(t => <label key={t.key} className="row check-row"><input type="checkbox" checked={l.tax_keys.includes(t.key)} onChange={e => set(i, { tax_keys: e.target.checked ? [...l.tax_keys, t.key] : l.tax_keys.filter(k => k !== t.key) })} /> {t.name} ({t.rate}%)</label>)}
        {l.discount_type ? <><label className="sr-only" htmlFor={`l-v-${i}`}>Discount</label><input id={`l-v-${i}`} className="input bl-disc" inputMode="decimal" placeholder="Discount" value={l.discount_value} onChange={e => set(i, { discount_value: e.target.value })} />
          <label className="sr-only" htmlFor={`l-t-${i}`}>Discount type</label><select id={`l-t-${i}`} className="input bl-dtype" value={l.discount_type} onChange={e => set(i, { discount_type: e.target.value as EditorLine['discount_type'], ...(e.target.value ? {} : { discount_value: '' }) })}><option value="percent">% off</option><option value="amount">{currency || 'Amount'} off</option><option value="">No discount</option></select></>
          : <button type="button" className="btn quiet" onClick={() => set(i, { discount_type: 'percent' })}>Add discount</button>}
        {lines.length > 1 && <button type="button" className="btn quiet" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>}</div></div>; })}
    <div className="row"><button type="button" className="btn" disabled={lines.length >= 100} onClick={() => setLines([...lines, blankLine()])}>Add another item</button>{items.length > 0 && <ScanItem items={items} onItem={scan} />}</div>
    <details className="more"><summary>Due date, notes and currency</summary><div className="stack">
      <div className="pair"><div className="field"><label htmlFor="inv-due">Due date (optional)</label><input id="inv-due" className="input" type="date" value={due} onChange={e => setDue(e.target.value)} /></div>
        <div className="field"><label htmlFor="inv-cur">Currency</label><input id="inv-cur" className="input" maxLength={3} value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} /></div></div>
      <div className="field"><label htmlFor="inv-notes">Notes</label><textarea id="inv-notes" className="input" maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></div></div></details>
    <dl className="bill-sum" aria-live="polite">{sum && Number(sum.discount) > 0 && <div><dt>Discount</dt><dd>-{money(sum.discount, currency)}</dd></div>}{sum && Number(sum.tax) > 0 && <div><dt>Tax</dt><dd>{money(sum.tax, currency)}</dd></div>}<div className="grand"><dt>Total</dt><dd>{sum ? money(sum.total, currency) : '-'}</dd></div></dl>
    <div className="row"><button type="button" className="btn primary" disabled={pending} onClick={() => save(true)}>{pending ? 'Saving…' : 'Make bill'}</button><button type="button" className="btn" disabled={pending} onClick={() => save(false)}>Save draft</button>{msg && <span role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ok' : 'err'}>{msg.text}</span>}</div>
    {taxes.length === 0 && <p className="muted">Need GST on bills? Add it once in Settings, Modules.</p>}
  </div>;
}
