import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { contactNames, invoiceBalances } from '../../../../lib/operations/service';
import { money } from '../../../../lib/operations/format';
import { OpsGate } from '../../../../components/OpsGate';
import { day } from '../../../../lib/crm/money';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function Billing() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  return <OpsGate module="billing" config={s.config} role={s.role}>{await Body(s)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>) {
  const db = await supabaseServer(); const list = await invoiceBalances(db, s.organizationId); const names = await contactNames(db, list.flatMap(i => (i.contact_id ? [i.contact_id] : [])));
  const issued = list.filter(i => i.status === 'issued'), out = new Map<string, number>(); for (const i of issued) if (Number(i.balance_due) > 0) out.set(i.currency, (out.get(i.currency) ?? 0) + Number(i.balance_due));
  const owing = issued.filter(i => Number(i.balance_due) > 0), late = issued.filter(i => i.overdue).length;
  return <div className="stack">
    <PageHeader title="Billing" actions={<Link className="btn primary" href="/work/billing/new">New invoice</Link>} />
    <div className="figures">
      <div><span className="fl">Outstanding</span><span className="fv">{out.size === 0 ? 'None' : [...out].map(([c, v]) => money(v, c)).join(', ')}</span><span className="fs">{owing.length} unpaid {owing.length === 1 ? 'invoice' : 'invoices'}</span></div>
      <div><span className="fl">Overdue</span><span className={`fv${late ? ' danger-text' : ''}`}>{late}</span><span className="fs">{late === 1 ? 'Invoice' : 'Invoices'} past the due date</span></div>
      <div><span className="fl">Drafts</span><span className="fv">{list.filter(i => i.status === 'draft').length}</span><span className="fs">Not issued yet</span></div>
    </div>
    <div className="table-wrap" role="region" aria-label="Invoices" tabIndex={0}><table><thead><tr><th scope="col">Number</th><th scope="col">Customer</th><th scope="col">Status</th><th scope="col">Due</th><th scope="col" className="right">Total</th><th scope="col" className="right">Balance due</th></tr></thead>
      <tbody>{list.map(i => <tr key={i.invoice_id}><td><Link href={`/work/billing/${i.invoice_id}`}>{i.number ?? 'Draft'}</Link></td><td>{i.contact_id ? names.get(i.contact_id) ?? 'Customer' : <span className="muted">None</span>}</td>
        <td><span className={`badge ${i.overdue ? 'late' : i.payment_state === 'paid' ? 'paid' : ''}`}>{i.overdue ? 'overdue' : i.payment_state.replace('_', ' ')}</span></td><td>{i.due_date ? day(i.due_date) : <span className="muted">Not set</span>}</td><td className="right">{money(i.total, i.currency)}</td><td className="right">{i.status === 'issued' ? money(i.balance_due, i.currency) : '-'}</td></tr>)}</tbody></table>{list.length === 0 && <p className="empty">No invoices yet.</p>}</div>
    <p className="muted small">Payments are recorded by your team unless an online payment provider is connected in Settings.</p>
  </div>;
}
