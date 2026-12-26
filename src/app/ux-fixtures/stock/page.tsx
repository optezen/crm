import { Frame } from '../fixture';
import { StockView } from '../../../components/ops/StockView';
import { StockScanner } from '../../../components/ops/StockScanner';
import { PageHeader } from '../../../components/ui/PageHeader';
// Sample data only.
const item = (n: number, name: string, on_hand: string, low_stock = false, track_stock = true) => ({ product_id: `p${n}`, sku: `SKU-${n}`, name, unit: 'pcs', active: true, low_stock_threshold: '10', on_hand, low_stock, price: String(n * 250), tax_keys: [] as string[], track_stock });
const flow = [0, 24, 0, 0, 12, 0, 0, 30, 0, 0, 0, 24, 0, 0].map((n, i) => ({ key: `d${i}`, label: `${i + 1} Jan`, in: n, out: [3, 5, 2, 7, 4, 0, 6, 8, 3, 5, 9, 4, 6, 2][i]! }));
const sellers = [{ productId: 'p1', sold: 42, change: 18 }, { productId: 'p2', sold: 27, change: -9 }, { productId: 'p4', sold: 11, change: null }];
export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  return <Frame><div className="stack"><PageHeader title="Stock" description="4 items in 1 place" actions={<StockScanner canReceive locations={[{ id: 'w1', name: 'Counter' }]} products={[{ id: 'p1', name: 'Soothing gel', sku: 'SKU-1', onHand: 48, unit: 'pcs' }, { id: 'p2', name: 'Face serum 30 ml', sku: 'SKU-2', onHand: 8, unit: 'pcs' }]} />} /><StockView metrics={{ flow, sellers }} manage currency="INR" taxes={[{ key: 'gst18', name: 'GST', rate: '18' }]} show={(await searchParams).show} items={[item(9, 'Consultation', '0', false, false), item(1, 'Soothing gel', '48'), item(2, 'Face serum 30 ml', '8', true), item(3, 'Sun cream', '0', true), item(4, 'Hair tonic', '27')]}
    moves={[{ id: 1, product: 'Face serum 30 ml', delta: 24, kind: 'receipt', note: 'From supplier', at: '2030-01-01T09:00:00Z' }, { id: 2, product: 'Soothing gel', delta: -2, kind: 'consumption', note: null, at: '2030-01-01T10:00:00Z' }]} /></div></Frame>;
}
