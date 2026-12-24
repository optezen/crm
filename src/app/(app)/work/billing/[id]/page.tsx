import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { contactNames, invoiceBalances, invoiceDetail, recentLeads } from '../../../../../lib/operations/service';
import { OpsGate } from '../../../../../components/OpsGate';
import { Card } from '../../../../../components/ui/Card';
import { OpButton } from '../../../../../components/OpForm';
import { InvoiceEditor, type EditorLine } from '../../../../../components/InvoiceEditor';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { Bill, BillLines, BillsView, billFilter } from '../../../../../components/ops/BillsView';

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ show?: string | string[] }> }) {
  const { id } = await params; const { show } = await searchParams; const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (id !== 'new' && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <OpsGate module="billing" config={s.config} role={s.role}>{await Body(s, id, show)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, id: string, show: unknown) {
  const db = await supabaseServer(), org = s.organizationId, cfg = s.config.operations?.billing ?? { enabled: true }, taxes = cfg.taxes ?? [];
  const customers = async () => (await recentLeads(db, org)).map(l => ({ id: l.id, name: l.full_name }));
  if (id === 'new') return <div className="stack form-page"><PageHeader title="New bill" back={{ href: '/work/billing', label: 'Bills' }} /><Card title=""><InvoiceEditor id={null} initial={{ leadId: '', currency: cfg.currency ?? 'INR', dueDate: '', notes: '', lines: [] }} taxes={taxes} leads={await customers()} /></Card></div>;
  const [d, list] = await Promise.all([invoiceDetail(db, org, id), invoiceBalances(db, org)]); if (!d.invoice) notFound();
  const i = d.invoice as Record<string, string | null>;
  const names = await contactNames(db, [...new Set([...list.map(x => x.contact_id), i.contact_id].flatMap(x => (x ? [x] : [])))]);
  const draft = i.status === 'draft';
  const initial = { leadId: String(i.lead_id ?? ''), currency: String(i.currency), dueDate: String(i.due_date ?? ''), notes: String(i.notes ?? ''), lines: d.lines.map(l => ({ description: String(l.description), quantity: String(l.quantity), unit_price: String(l.unit_price), discount_type: (l.discount_type ?? '') as EditorLine['discount_type'], discount_value: l.discount_value == null ? '' : String(l.discount_value), tax_keys: (l.tax_keys as string[]) ?? [] })) };
  return <BillsView list={list} names={names} show={billFilter(show)} openId={id} reading>
    {draft ? <div className="stack">
      <div className="row between bill-bar"><span className="row"><span className="badge">Draft</span><span className="muted">You can still change it.</span></span><span className="row">
        <OpButton fn="invoice_cancel_draft" args={{ p_id: id }} label="Discard draft" confirmText="Cancel this draft?" redirectTo="/work/billing" message="Draft cancelled." />
        <OpButton fn="invoice_issue" args={{ p_id: id }} label="Issue bill" kind="primary" confirmText="Issue this bill? It gets a number and can no longer be edited; corrections use credit notes." message="Issued." /></span></div>
      <Card title="Edit draft"><InvoiceEditor id={id} initial={initial} taxes={taxes} leads={await customers()} /></Card>
      <Card title="Saved totals" description="Tax rates are fixed when you issue the bill."><BillLines d={d} /></Card></div>
      : <Bill d={d} id={id} business={s.config.businessName} customer={names.get(String(i.contact_id)) ?? 'No customer'} admin={s.role === 'owner' || s.role === 'admin'} />}
  </BillsView>;
}
