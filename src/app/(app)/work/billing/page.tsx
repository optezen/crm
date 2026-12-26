import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { allBalances, contactNames, invoiceDetail, issuedSince, paymentsSince } from '../../../../lib/operations/service';
import { OpsGate } from '../../../../components/OpsGate';
import { billingMetrics, dayKey } from '../../../../lib/operations/metrics';
import { Bill, BILLS_SHOWN, BillsView, billFilter, billsFor } from '../../../../components/ops/BillsView';

export default async function Billing({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const s = await getWorkspaceState(); const { show } = await searchParams; if (s.status !== 'ready') return null;
  return <OpsGate module="billing" config={s.config} role={s.role}>{await Body(s, show)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, want: unknown) {
  const db = await supabaseServer(), show = billFilter(want), org = s.organizationId, now = new Date();
  const timeZone = s.config.operations?.appointments?.timezone ?? 'Asia/Kolkata', currency = s.config.operations?.billing?.currency ?? 'INR';
  const month = dayKey(now, timeZone).slice(0, 7), start = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 6, 1)).toISOString().slice(0, 10);
  const [list, issued, payments] = await Promise.all([allBalances(db, org), issuedSince(db, org, start), paymentsSince(db, org, start)]);
  const metrics = billingMetrics({ balances: list, issued, payments, currency, timeZone, now });
  // The newest issued bill is already open beside the list, so the page is never half empty. Drafts open in the editor on their own page.
  const rows = billsFor(list, show).slice(0, BILLS_SHOWN), first = rows.find(i => i.status === 'issued');
  const [names, d] = await Promise.all([contactNames(db, [...new Set([...rows.flatMap(i => (i.contact_id ? [i.contact_id] : [])), ...metrics.owing.flatMap(o => (o.contactId ? [o.contactId] : []))])]), first ? invoiceDetail(db, s.organizationId, first.invoice_id) : null]);
  return <BillsView metrics={metrics} list={list} names={names} show={show} openId={first?.invoice_id} reading={false}>
    {first && d?.invoice ? <Bill d={d} id={first.invoice_id} business={s.config.businessName} customer={names.get(first.contact_id ?? '') ?? 'No customer'} admin={s.role === 'owner' || s.role === 'admin'} /> : undefined}</BillsView>;
}
