import { BrandMark } from '../ui/BrandMark';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { InvoiceBalance, invoiceDetail } from '../../lib/operations/service';
import { money } from '../../lib/operations/format';
import { day } from '../../lib/crm/money';
import type { BillingMetrics } from '../../lib/operations/metrics';
import { BillingBoard } from './BillingBoard';
import { LiveRefresh } from './LiveRefresh';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { LocalTime } from '../ui/LocalTime';
import { OpDialog } from '../ui/OpDialog';
import { PageHeader } from '../ui/PageHeader';

const METHODS: [string, string][] = [['cash', 'Cash'], ['bank_transfer', 'Bank transfer'], ['card', 'Card (recorded manually)'], ['upi', 'UPI (recorded manually)'], ['cheque', 'Cheque'], ['other', 'Other']];
const words = (v: unknown) => { const t = String(v ?? '').replaceAll('_', ' '); return t ? t[0]!.toUpperCase() + t.slice(1) : ''; };
const FILTERS = [['all', 'All'], ['unpaid', 'Unpaid'], ['late', 'Overdue'], ['paid', 'Paid'], ['draft', 'Quotes / Drafts']] as const;
export const BILLS_SHOWN = 100;
export type BillFilter = (typeof FILTERS)[number][0];
export const billFilter = (v: unknown): BillFilter => FILTERS.find(([k]) => k === v)?.[0] ?? 'all';
/** Drafts first, because they still need work, then the newest number. */
export const billsFor = (list: InvoiceBalance[], show: BillFilter) => list
  .filter(i => show === 'all' || (show === 'draft' ? i.status === 'draft' : show === 'late' ? !!i.overdue : show === 'paid' ? i.payment_state === 'paid' : i.status === 'issued' && Number(i.balance_due) > 0))
  .sort((a, b) => Number(b.status === 'draft') - Number(a.status === 'draft') || (b.number ?? '').localeCompare(a.number ?? '', 'en', { numeric: true }));
const state = (i: { status: string; payment_state?: unknown; overdue?: unknown }): [string, string] => i.status === 'draft' ? ['Draft', ''] : i.status === 'cancelled' ? ['Cancelled', ''] : i.overdue ? ['Overdue', 'late'] : [words(i.payment_state), i.payment_state === 'paid' ? 'paid' : 'warn'];

/** The list of bills on the left and the open one on the right, like a mail app. On a phone it is one or the other. */
export function BillsView({ list, names, show, openId, reading, children, metrics }: { metrics?: BillingMetrics; list: InvoiceBalance[]; names: Map<string, string>; show: BillFilter; openId?: string; reading: boolean; children?: ReactNode }) {
  const owing = list.filter(i => i.status === 'issued' && Number(i.balance_due) > 0), late = list.filter(i => i.overdue).length, out = new Map<string, number>();
  for (const i of owing) out.set(i.currency, (out.get(i.currency) ?? 0) + Number(i.balance_due));
  const all = billsFor(list, show), rows = all.slice(0, BILLS_SHOWN), keep = show === 'all' ? '' : `?show=${show}`;
  return <div className={`stack bills${reading ? ' reading' : ''}`}>
    <PageHeader title="Bills & quotes" description={list.length === 0 ? undefined : <>{out.size === 0 ? 'Nobody owes you money' : `${[...out].map(([c, v]) => money(v, c)).join(', ')} to collect from ${owing.length} ${owing.length === 1 ? 'bill' : 'bills'}`}{late > 0 && <span className="danger-text">, {late} overdue</span>}</>} actions={<><LiveRefresh /><Link className="btn primary" href="/work/billing/new"><Icon name="plus" />New bill / quote</Link></>} />
    {metrics && !reading && list.length > 0 && <BillingBoard m={metrics} names={names} show={show} />}
    <div className="bills-grid">
      <section className="card bill-list" aria-label="All bills">
        <nav className="tabs" aria-label="Show bills">{FILTERS.map(([k, l]) => <Link key={k} href={`/work/billing${k === 'all' ? '' : `?show=${k}`}`} aria-current={k === show ? 'page' : undefined}>{l}</Link>)}</nav>
        {rows.length === 0 ? <p className="empty">{list.length === 0 ? 'No bills yet. Press New bill to make the first one.' : 'No bills here.'}</p>
          : <ul>{rows.map(i => { const [text, tone] = state(i); return <li key={i.invoice_id}><Link href={`/work/billing/${i.invoice_id}${keep}`} aria-current={i.invoice_id === openId ? 'true' : undefined}>
            <span><small>{i.number ?? 'Draft'}</small><strong>{i.contact_id ? names.get(i.contact_id) ?? 'Customer' : 'No customer'}</strong></span>
            <span className="end"><strong className="num">{money(i.total, i.currency)}</strong><span className={`badge ${tone}`}>{text}</span></span></Link></li>; })}</ul>}
        {all.length > rows.length && <p className="muted small">Showing the newest {rows.length} of {all.length}.</p>}
      </section>
      <div className="bill-open">{reading && <Link className="crumb bill-back" href={`/work/billing${keep}`}><Icon name="back" size={16} />All bills</Link>}{children ?? <section className="card empty-state"><strong>No bill open</strong>Choose one from the list to read it here.</section>}</div>
    </div>
    <p className="muted small">Payments are recorded by your team unless an online payment provider is connected in Settings.</p>
  </div>;
}

type Detail = Awaited<ReturnType<typeof invoiceDetail>>;
export function BillLines({ d }: { d: Detail }) {
  const i = d.invoice as Record<string, string | null>, cur = String(i.currency);
  const sum = (label: string, v: unknown, cls?: string) => <div className={cls}><dt>{label}</dt><dd className="num">{money(String(v ?? 0), cur)}</dd></div>;
  const off = d.lines.some(l => Number(l.discount) > 0), tax = d.lines.some(l => Number(l.tax) > 0);
  return <><div className="table-wrap" role="region" aria-label="Bill lines" tabIndex={0}><table><thead><tr><th scope="col">Item</th><th scope="col" className="right">Qty</th><th scope="col" className="right">Price</th>{off && <th scope="col" className="right">Discount</th>}{tax && <th scope="col" className="right">Tax</th>}<th scope="col" className="right">Amount</th></tr></thead>
    <tbody>{d.lines.map(l => <tr key={String(l.position)}><td>{String(l.description)}</td><td className="right">{String(l.quantity)}</td><td className="right">{money(String(l.unit_price), cur)}</td>{off && <td className="right">{money(String(l.discount), cur)}</td>}{tax && <td className="right">{money(String(l.tax), cur)}</td>}<td className="right">{money(String(l.line_total), cur)}</td></tr>)}</tbody></table></div>
    <dl className="bill-sum">{sum('Subtotal', i.subtotal)}{Number(i.discount_total) > 0 && sum('Discount', `-${i.discount_total}`)}{sum('Tax', i.tax_total)}{sum('Total', i.total, 'total')}</dl></>;
}

/** One issued bill, drawn like the paper the customer gets, with its payments underneath. */
export function Bill({ d, id, business, logo, customer, admin }: { d: Detail; id: string; business: string; logo?: string; customer: string; admin: boolean }) {
  const i = d.invoice as Record<string, string | null>, cur = String(i.currency), b = d.balance ?? {}, owed = Number(b.balance_due ?? 0);
  const [text, tone] = state({ status: String(i.status), payment_state: b.payment_state, overdue: b.overdue });
  const issued = i.issue_date;
  const row = (label: string, v: unknown) => <div><dt>{label}</dt><dd className="num">{money(String(v ?? 0), cur)}</dd></div>;
  return <div className="stack">
    <div className="row between bill-bar"><span className="row"><span className={`badge ${tone}`}>{text}</span>{i.status === 'issued' && owed > 0 && <span className="muted">{money(owed, cur)} to collect</span>}</span>
      {i.status === 'issued' && <span className="row"><a className="btn" href={`/api/billing/invoices/${id}/pdf`}><Icon name="download" size={16} />PDF</a>
        {admin && <OpDialog label="Credit note" note="Reduces what the customer owes. Tax is reversed proportionally." fn="credit_note_issue" fixed={{ p_invoice: id }} fields={[{ name: 'p_amount', label: 'Credit amount (incl. tax)', type: 'number', required: true, step: '0.01' }, { name: 'p_reason', label: 'Reason', required: true }]} submit="Issue credit note" message="Credit note issued." />}
        {admin && owed < 0 && <OpDialog label="Record refund" note="Records money returned to the customer. Optezen does not send money." fn="refund_record" fixed={{ p_invoice: id, p_key: randomUUID() }} fields={[{ name: 'p_amount', label: 'Amount', type: 'number', required: true, step: '0.01', defaultValue: (-owed).toFixed(2) }, { name: 'p_method', label: 'Method', type: 'select', required: true, options: METHODS, defaultValue: 'bank_transfer' }, { name: 'p_reference', label: 'Reference' }, { name: 'p_reason', label: 'Reason', required: true }]} submit="Record refund" message="Refund recorded." />}
        {owed > 0 && <OpDialog label="Record payment" primary note="Records money you received. It does not charge the customer." fn="payment_record" fixed={{ p_invoice: id, p_key: randomUUID(), p_received: null }} fields={[{ name: 'p_amount', label: 'Amount', type: 'number', required: true, step: '0.01', defaultValue: owed.toFixed(2) }, { name: 'p_method', label: 'Method', type: 'select', required: true, options: METHODS, defaultValue: 'cash' }, { name: 'p_reference', label: 'Reference' }, { name: 'p_note', label: 'Note' }]} submit="Record payment" message="Payment recorded." />}</span>}</div>
    <article className="card paper" aria-label={`Bill ${i.number ?? ''}`}>
      <header><span className="who"><BrandMark name={business} logo={logo} size="lg" /><strong>{business}</strong></span><div className="paper-no"><h2>{i.number ?? 'Cancelled draft'}</h2><small>{issued && <>Issued {day(String(issued).slice(0, 10))}</>}{i.due_date && <><br />Due {day(i.due_date)}</>}</small></div></header>
      <div><small className="muted">For</small><p><strong>{customer}</strong></p></div>
      <BillLines d={d} />
      {i.notes && <p className="paper-note">{i.notes}</p>}
    </article>
    {i.status === 'issued' && <div className="grid cols-3">
      <Card title="Money"><dl className="money-list">{row('Total', i.total)}{row('Paid', b.paid)}{Number(b.credited ?? 0) > 0 && row('Credited', b.credited)}{Number(b.refunded ?? 0) > 0 && row('Refunded', b.refunded)}{row(owed >= 0 ? 'Still to pay' : 'Owed to customer', Math.abs(owed))}</dl></Card>
      <Card title="Payments">{d.payments.length === 0 ? <p className="muted">No payment yet.</p> : <ul className="list">{d.payments.map((p, k) => <li key={k}><div className="row between"><strong>{words(p.kind)}</strong><span className="num">{money(String(p.amount), cur)}</span></div><div className="muted small">{METHODS.find(([k]) => k === p.method)?.[1].replace(' (recorded manually)', '') ?? words(p.method)}{p.reference ? `, ref ${p.reference}` : ''}, {p.source === 'manual' ? 'recorded by your team' : 'paid online'}</div></li>)}</ul>}</Card>
      {d.creditNotes.length > 0 && <Card title="Credit notes"><ul className="list">{d.creditNotes.map((c, k) => <li key={k}><div className="row between"><strong>{String(c.number)}</strong><span className="num">{money(String(c.amount), cur)}</span></div><div className="muted small">{String(c.reason)}</div></li>)}</ul></Card>}
    </div>}
    {d.ledger.length > 0 && <details className="card ld-fold"><summary>Every change to this bill<Icon name="down" size={15} /></summary><p className="muted">An issued bill never changes. Corrections are made with credit notes.</p><div className="table-wrap" role="region" aria-label="Ledger" tabIndex={0}><table><thead><tr><th scope="col">When</th><th scope="col">Entry</th><th scope="col" className="right">Effect on balance</th></tr></thead><tbody>{d.ledger.map((l, k) => <tr key={k}><td><LocalTime iso={String(l.created_at)} /></td><td>{words(l.kind)}</td><td className="right">{money(String(l.amount), cur)}</td></tr>)}</tbody></table></div></details>}
  </div>;
}
