import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { products } from '../../../../../lib/operations/service';
import { OpsGate } from '../../../../../components/OpsGate';
import { LabelSheet } from '../../../../../components/ops/LabelSheet';

export default async function Labels({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const s = await getWorkspaceState(), { item } = await searchParams; if (s.status !== 'ready') return null;
  const items = (await products(await supabaseServer(), s.organizationId)).filter(p => p.active);
  return <OpsGate module="inventory" config={s.config} role={s.role}>
    <LabelSheet start={item} currency={s.config.operations?.billing?.currency ?? 'INR'} items={items.map(p => ({ id: p.product_id, name: p.name, sku: p.sku, price: p.price == null ? null : String(p.price) }))} /></OpsGate>;
}
