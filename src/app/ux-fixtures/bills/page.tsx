import { Frame } from '../fixture';
import { Bill, BillLines, BillsView, billFilter } from '../../../components/ops/BillsView';
import { InvoiceEditor } from '../../../components/InvoiceEditor';
import { OpButton } from '../../../components/OpForm';
import { Card } from '../../../components/ui/Card';
import type { InvoiceBalance } from '../../../lib/operations/service';
// Sample data only: ?reading=1 is a bill opened from the list, ?draft=1 is a draft being edited.
const bill = (n: number, contact: string, total: string, over: Partial<InvoiceBalance> = {}): InvoiceBalance => ({ invoice_id: `i${n}`, number: `INV-000${n}`, status: 'issued', currency: 'INR', total, due_date: '2030-01-15', contact_id: contact, paid: '0', refunded: '0', credited: '0', balance_due: total, payment_state: 'unpaid', overdue: false, ...over });
const list = [bill(4, 'a', '62540.00'), bill(3, 'b', '24000.00', { overdue: true }), bill(2, 'c', '26000.00', { paid: '26000.00', balance_due: '0', payment_state: 'paid' }), bill(5, 'b', '9000.00', { number: null, status: 'draft', payment_state: 'draft' })];
const d = { invoice: { status: 'issued', number: 'INV-0004', currency: 'INR', issue_date: '2030-01-01', due_date: '2030-01-15', subtotal: '57200.00', discount_total: '4200.00', tax_total: '9540.00', total: '62540.00', notes: 'Pay by UPI or card.' }, lines: [{ position: 1, description: 'Six visit plan', quantity: '6', unit_price: '9000.00', discount: '4200.00', tax: '8964.00', line_total: '58764.00' }, { position: 2, description: 'First visit fee', quantity: '1', unit_price: '3200.00', discount: '0', tax: '576.00', line_total: '3776.00' }], payments: [{ kind: 'payment', amount: '10000.00', method: 'upi', source: 'manual', reference: 'TX1' }], creditNotes: [], ledger: [{ kind: 'invoice_issued', amount: '62540.00', created_at: '2030-01-01T09:00:00Z' }], balance: { balance_due: '52540.00', payment_state: 'partially_paid', paid: '10000.00', refunded: '0', credited: '0', overdue: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string; reading?: string; draft?: string }> }) {
  const sp = await searchParams;
  return <Frame><BillsView list={list} names={new Map([['a', 'Asha Patel'], ['b', 'Ravi Kumar'], ['c', 'Meera Iyer']])} show={billFilter(sp.show)} openId={sp.draft ? 'i5' : 'i4'} reading={!!(sp.reading || sp.draft)}>
    {sp.draft ? <div className="stack"><div className="row between bill-bar"><span className="badge">Draft</span><OpButton fn="invoice_cancel_draft" args={{ p_id: 'i5' }} label="Discard draft" redirectTo="/work/billing" /></div><Card title="Edit draft"><InvoiceEditor id="i5" initial={{ leadId: '', currency: 'INR', dueDate: '', notes: '', lines: [] }} taxes={[{ key: 'gst', name: 'GST', rate: '18' }]} leads={[]} /></Card><Card title="Saved totals"><BillLines d={d} /></Card></div>
      : <Bill d={d} id="i4" business="Fixture Co" customer="Asha Patel" admin />}</BillsView></Frame>;
}
