import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { contactNames, invoiceDetail, recentLeads } from '../../../../../lib/operations/service';
import { OpsGate } from '../../../../../components/OpsGate';
import { Card } from '../../../../../components/ui/Card';
import { LocalTime } from '../../../../../components/ui/LocalTime';
import { day } from '../../../../../lib/crm/money';
import { OpDialog } from '../../../../../components/ui/OpDialog';
import { OpButton } from '../../../../../components/OpForm';
import { InvoiceEditor, type EditorLine } from '../../../../../components/InvoiceEditor';
import { money } from '../../../../../lib/operations/format';
import { PageHeader } from '../../../../../components/ui/PageHeader';

const METHODS: [string, string][] = [['cash', 'Cash'], ['bank_transfer', 'Bank transfer'], ['card', 'Card (recorded manually)'], ['upi', 'UPI (recorded manually)'], ['cheque', 'Cheque'], ['other', 'Other']];
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (id !== 'new' && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <OpsGate module="billing" config={s.config} role={s.role}>{await Body(s, id)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, id: string) {
  const db = await supabaseServer(), org = s.organizationId, cfg = s.config.operations?.billing ?? { enabled: true }, taxes = cfg.taxes ?? [], leads = (await recentLeads(db, org)).map(l => ({ id: l.id, name: l.full_name }));
  const blank = { leadId: '', currency: cfg.currency ?? 'INR', dueDate: '', notes: '', lines: [] as EditorLine[] };
  if (id === 'new') return <div className="stack"><PageHeader title="New invoice" back={{ href: '/work/billing', label: 'Billing' }} /><Card title=""><InvoiceEditor id={null} initial={blank} taxes={taxes} leads={leads} /></Card></div>;
  const d = await invoiceDetail(db, org, id); if (!d.invoice) notFound();
  const i = d.invoice as Record<string, string | null>; const cur = String(i.currency); const names = await contactNames(db, i.contact_id ? [String(i.contact_id)] : []);
  const lineTable = <div className="table-wrap" role="region" aria-label="Invoice lines" tabIndex={0}><table><thead><tr><th scope="col">#</th><th scope="col">Description</th><th scope="col" className="right">Qty</th><th scope="col" className="right">Unit price</th><th scope="col" className="right">Discount</th><th scope="col" className="right">Tax</th><th scope="col" className="right">Total</th></tr></thead>
    <tbody>{d.lines.map(l => <tr key={String(l.position)}><td>{String(l.position)}</td><td>{String(l.description)}</td><td className="right">{String(l.quantity)}</td><td className="right">{money(String(l.unit_price), cur)}</td><td className="right">{money(String(l.discount), cur)}</td><td className="right">{money(String(l.tax), cur)}</td><td className="right">{money(String(l.line_total), cur)}</td></tr>)}</tbody></table></div>;
  const sum = (label: string, v: string | null | undefined, strong = false) => <><dt>{label}</dt><dd className="num">{strong ? <strong>{money(String(v ?? 0), cur)}</strong> : money(String(v ?? 0), cur)}</dd></>;
  const totals = <dl className="kv totals">{sum('Subtotal', i.subtotal)}{Number(i.discount_total) > 0 && sum('Discounts', `-${i.discount_total}`)}{sum('Tax', i.tax_total)}{sum('Total', i.total, true)}</dl>;
  if (i.status === 'draft') {
    const initial = { leadId: String(i.lead_id ?? ''), currency: cur, dueDate: String(i.due_date ?? ''), notes: String(i.notes ?? ''), lines: d.lines.map(l => ({ description: String(l.description), quantity: String(l.quantity), unit_price: String(l.unit_price), discount_type: (l.discount_type ?? '') as EditorLine['discount_type'], discount_value: l.discount_value == null ? '' : String(l.discount_value), tax_keys: (l.tax_keys as string[]) ?? [] })) };
    return <div className="stack"><PageHeader title="Draft invoice" back={{ href: '/work/billing', label: 'Billing' }} description="Not issued yet. It can still be edited." actions={<><OpButton fn="invoice_cancel_draft" args={{ p_id: id }} label="Discard draft" confirmText="Cancel this draft?" redirectTo={() => '/work/billing'} message="Draft cancelled." /><OpButton fn="invoice_issue" args={{ p_id: id }} label="Issue invoice" kind="primary" confirmText="Issue this invoice? It gets a number and can no longer be edited; corrections use credit notes." message="Issued." /></>} />
      <Card title=""><InvoiceEditor id={id} initial={initial} taxes={taxes} leads={leads} /></Card>
      <Card title="Saved totals" description="Tax rates are fixed when you issue the invoice.">{lineTable}{totals}</Card></div>;
  }
  const b = d.balance ?? {}; const owed = Number(b.balance_due ?? 0); const admin = s.role === 'owner' || s.role === 'admin';
  return <div className="stack">
    <PageHeader title={String(i.number)} back={{ href: '/work/billing', label: 'Billing' }} badge={<span className={`badge ${b.overdue ? 'late' : b.payment_state === 'paid' ? 'paid' : ''}`}>{b.overdue ? 'overdue' : String(b.payment_state ?? '').replace('_', ' ')}</span>} description={i.status === 'cancelled' ? 'Cancelled draft' : <>{names.get(String(i.contact_id)) ?? 'No customer'}, issued <LocalTime iso={String((d.invoice as { snapshot?: { issued_at?: string } }).snapshot?.issued_at ?? i.issue_date)} />, due {day(i.due_date)}</>} actions={i.status === 'issued' && <><a className="btn" href={`/api/billing/invoices/${id}/pdf`}>Download PDF</a>
      {admin && <OpDialog label="Credit note" note="Reduces what the customer owes. Tax is reversed proportionally." fn="credit_note_issue" fixed={{ p_invoice: id }} fields={[{ name: 'p_amount', label: 'Credit amount (incl. tax)', type: 'number', required: true, step: '0.01' }, { name: 'p_reason', label: 'Reason', required: true }]} submit="Issue credit note" message="Credit note issued." />}
      {admin && owed < 0 && <OpDialog label="Record refund" note="Records money returned to the customer. Optezen does not send money." fn="refund_record" fixed={{ p_invoice: id, p_key: randomUUID() }} fields={[{ name: 'p_amount', label: 'Amount', type: 'number', required: true, step: '0.01', defaultValue: (-owed).toFixed(2) }, { name: 'p_method', label: 'Method', type: 'select', required: true, options: METHODS, defaultValue: 'bank_transfer' }, { name: 'p_reference', label: 'Reference' }, { name: 'p_reason', label: 'Reason', required: true }]} submit="Record refund" message="Refund recorded." />}
      {owed > 0 && <OpDialog label="Record payment" primary note="Records money you received. It does not charge the customer." fn="payment_record" fixed={{ p_invoice: id, p_key: randomUUID(), p_received: null }} fields={[{ name: 'p_amount', label: 'Amount', type: 'number', required: true, step: '0.01', defaultValue: owed.toFixed(2) }, { name: 'p_method', label: 'Method', type: 'select', required: true, options: METHODS, defaultValue: 'cash' }, { name: 'p_reference', label: 'Reference' }, { name: 'p_note', label: 'Note' }]} submit="Record payment" message="Payment recorded." />}</>} />
    <div className="rec">
      <div className="stack"><Card title="Lines" description="An issued invoice never changes. Corrections are made with credit notes.">{lineTable}{totals}</Card>
        <Card title="Ledger"><div className="table-wrap" role="region" aria-label="Ledger" tabIndex={0}><table><thead><tr><th scope="col">When</th><th scope="col">Entry</th><th scope="col" className="right">Effect on balance</th></tr></thead><tbody>{d.ledger.map((l, k) => <tr key={k}><td><LocalTime iso={String(l.created_at)} /></td><td>{words(l.kind)}</td><td className="right">{money(String(l.amount), cur)}</td></tr>)}</tbody></table></div></Card></div>
      <div className="stack">
        <Card title="Balance"><dl className="kv">{sum('Total', i.total)}{sum('Paid', String(b.paid ?? 0))}{Number(b.credited ?? 0) > 0 && sum('Credited', String(b.credited))}{Number(b.refunded ?? 0) > 0 && sum('Refunded', String(b.refunded))}{sum(owed >= 0 ? 'Outstanding' : 'Owed to customer', String(Math.abs(owed)), true)}</dl></Card>
        {d.payments.length > 0 && <Card title="Payments"><ul className="list">{d.payments.map((p, k) => <li key={k}><div className="row between"><strong>{words(p.kind)}</strong><span className="num">{money(String(p.amount), cur)}</span></div><div className="muted small">{words(p.method)}{p.reference ? `, ref ${p.reference}` : ''}, {words(p.source).toLowerCase()}</div></li>)}</ul></Card>}
        {d.creditNotes.length > 0 && <Card title="Credit notes"><ul className="list">{d.creditNotes.map((c, k) => <li key={k}><div className="row between"><strong>{String(c.number)}</strong><span className="num">{money(String(c.amount), cur)}</span></div><div className="muted small">{String(c.reason)}</div></li>)}</ul></Card>}
      </div></div>
  </div>;
}
const words = (v: unknown) => { const t = String(v ?? '').replaceAll('_', ' '); return t ? t[0]!.toUpperCase() + t.slice(1) : ''; };
