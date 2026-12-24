import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { contactNames, invoiceBalances, invoiceDetail } from '../../../../lib/operations/service';
import { OpsGate } from '../../../../components/OpsGate';
import { Bill, BillsView, billFilter, billsFor } from '../../../../components/ops/BillsView';

export default async function Billing({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const s = await getWorkspaceState(); const { show } = await searchParams; if (s.status !== 'ready') return null;
  return <OpsGate module="billing" config={s.config} role={s.role}>{await Body(s, show)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, want: unknown) {
  const db = await supabaseServer(), show = billFilter(want), list = await invoiceBalances(db, s.organizationId);
  // The newest issued bill is already open beside the list, so the page is never half empty. Drafts open in the editor on their own page.
  const first = billsFor(list, show).find(i => i.status === 'issued');
  const [names, d] = await Promise.all([contactNames(db, list.flatMap(i => (i.contact_id ? [i.contact_id] : []))), first ? invoiceDetail(db, s.organizationId, first.invoice_id) : null]);
  return <BillsView list={list} names={names} show={show} openId={first?.invoice_id} reading={false}>
    {first && d?.invoice ? <Bill d={d} id={first.invoice_id} business={s.config.businessName} customer={names.get(first.contact_id ?? '') ?? 'No customer'} admin={s.role === 'owner' || s.role === 'admin'} /> : undefined}</BillsView>;
}
