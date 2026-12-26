import { logoUrl } from '../../../../../lib/workspace/brand';
import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { contactNames, invoiceBalances, invoiceDetail, products, recentLeads } from '../../../../../lib/operations/service';
import { opsEnabled } from '../../../../../lib/operations/ops';
import { OpsGate } from '../../../../../components/OpsGate';
import { Card } from '../../../../../components/ui/Card';
import { OpButton } from '../../../../../components/OpForm';
import { InvoiceEditor, type BillItem, type EditorLine } from '../../../../../components/InvoiceEditor';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { Bill, BillsView, billFilter } from '../../../../../components/ops/BillsView';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ show?: string | string[]; deal?: string | string[] }> }) {
  const { id } = await params; const { show, deal } = await searchParams; const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (id !== 'new' && !UUID.test(id)) notFound();
  return <OpsGate module="billing" config={s.config} role={s.role}>{await Body(s, id, show, typeof deal === 'string' && UUID.test(deal) ? deal : null)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, id: string, show: unknown, dealId: string | null) {
  const db = await supabaseServer(), org = s.organizationId, cfg = s.config.operations?.billing ?? { enabled: true }, taxes = cfg.taxes ?? [];
  // the picker lists the latest leads; the bill's own customer is added when it is older than those
  const customers = async (own?: string | null) => {
    const list = await recentLeads(db, org); if (own && !list.some(l => l.id === own)) { const { data } = await db.from('crm_lead_list').select('id, full_name').eq('organization_id', org).eq('id', own).maybeSingle(); if (data) list.unshift(data as { id: string; full_name: string }); }
    return list.map(l => ({ id: l.id, name: l.full_name }));
  };
  const billItems = async (): Promise<BillItem[]> => opsEnabled(s.config, 'inventory') ? (await products(db, org)).filter(p => p.active).map(p => ({ id: p.product_id, name: p.name, sku: p.sku, unit: p.unit, price: p.price == null ? null : String(p.price), taxKeys: p.tax_keys ?? [], left: p.track_stock ? Number(p.on_hand) : null })) : [];
  if (id === 'new') {
    const { data: deal } = dealId ? await db.from('deals').select('title, amount, currency, lead_id').eq('organization_id', org).eq('id', dealId).maybeSingle() : { data: null };
    const [leads, items] = await Promise.all([customers(deal?.lead_id), billItems()]);
    const lines: EditorLine[] = deal ? [{ product_id: '', description: String(deal.title).slice(0, 200), quantity: '1', unit_price: deal.amount == null ? '' : String(deal.amount), discount_type: '', discount_value: '', tax_keys: [] }] : [];
    return <div className="stack form-page"><PageHeader title="New bill" back={{ href: '/work/billing', label: 'Bills' }} /><Card title=""><InvoiceEditor id={null} initial={{ leadId: leads.some(l => l.id === deal?.lead_id) ? String(deal?.lead_id) : '', currency: deal?.currency ?? cfg.currency ?? 'INR', dueDate: '', notes: '', lines }} taxes={taxes} leads={leads} items={items} /></Card></div>;
  }
  const [d, list] = await Promise.all([invoiceDetail(db, org, id), invoiceBalances(db, org)]); if (!d.invoice) notFound();
  const i = d.invoice as Record<string, string | null>;
  const names = await contactNames(db, [...new Set([...list.map(x => x.contact_id), i.contact_id].flatMap(x => (x ? [x] : [])))]);
  const draft = i.status === 'draft', [draftLeads, draftItems] = draft ? await Promise.all([customers(i.lead_id), billItems()]) : [[], []];
  const initial = { leadId: String(i.lead_id ?? ''), currency: String(i.currency), dueDate: String(i.due_date ?? ''), notes: String(i.notes ?? ''), lines: d.lines.map(l => ({ product_id: String(l.product_id ?? ''), description: String(l.description), quantity: String(l.quantity), unit_price: String(l.unit_price), discount_type: (l.discount_type ?? '') as EditorLine['discount_type'], discount_value: l.discount_value == null ? '' : String(l.discount_value), tax_keys: (l.tax_keys as string[]) ?? [] })) };
  return <BillsView list={list} names={names} show={billFilter(show)} openId={id} reading>
    {draft ? <div className="stack">
      <div className="row between bill-bar"><span className="row"><span className="badge">Draft</span><span className="muted">You can still change it.</span></span><span className="row">
        <OpButton fn="invoice_cancel_draft" args={{ p_id: id }} label="Discard draft" confirmText="Cancel this draft?" redirectTo="/work/billing" message="Draft cancelled." />
        </span></div>
      <Card title="Edit draft"><InvoiceEditor id={id} initial={initial} taxes={taxes} leads={draftLeads} items={draftItems} /></Card>
      </div>
      : <Bill d={d} id={id} business={s.config.businessName} logo={logoUrl(s.brand)} customer={names.get(String(i.contact_id)) ?? 'No customer'} admin={s.role === 'owner' || s.role === 'admin'} />}
  </BillsView>;
}
