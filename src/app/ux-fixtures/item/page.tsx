import { Frame } from '../fixture';
import { ItemView } from '../../../components/ops/ItemView';
import { itemTrend } from '../../../lib/operations/metrics';
// Sample data only.
const now = new Date('2030-01-31T10:00:00Z');
const at = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const moves = [[27, 40, 'receipt'], [24, -3, 'consumption'], [21, -6, 'consumption'], [17, -4, 'consumption'], [12, 24, 'receipt'], [9, -5, 'consumption'], [6, -7, 'consumption'], [3, -4, 'consumption'], [1, -2, 'consumption']] as const;
export default function Page() {
  const rows = moves.map(([d, quantity_delta, kind], i) => ({ product_id: 'p1', kind, quantity_delta: String(quantity_delta), created_at: at(d), seq: i }));
  return <Frame><ItemView item={{ name: 'Soothing gel', sku: 'SKU-1', unit: 'pcs', price: '250', onHand: 48, low: false, tracked: true, active: true, warnAt: '10' }} currency="INR" printHref="/ux-fixtures/labels" trend={itemTrend(rows as never, 48, 'Asia/Kolkata', now)}
    places={[{ name: 'Counter', quantity: 30 }, { name: 'Store room', quantity: 18 }]} moves={rows.map(r => ({ id: r.seq, product: 'Counter', delta: Number(r.quantity_delta), kind: r.kind, note: r.kind === 'receipt' ? 'From supplier' : null, at: r.created_at })).reverse()} /></Frame>;
}
