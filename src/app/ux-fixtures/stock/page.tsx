import { Frame } from '../fixture';
import { StockView } from '../../../components/ops/StockView';
import { StockScanner } from '../../../components/ops/StockScanner';
import { PageHeader } from '../../../components/ui/PageHeader';
// Sample data only.
const item = (n: number, name: string, on_hand: string, low_stock = false) => ({ product_id: `p${n}`, sku: `SKU-${n}`, name, unit: 'pcs', active: true, low_stock_threshold: '10', on_hand, low_stock });
export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  return <Frame><div className="stack"><PageHeader title="Stock" description="4 items in 1 place" actions={<StockScanner canReceive locations={[{ id: 'w1', name: 'Counter' }]} products={[{ id: 'p1', name: 'Soothing gel', sku: 'SKU-1', onHand: 48, unit: 'pcs' }, { id: 'p2', name: 'Face serum 30 ml', sku: 'SKU-2', onHand: 8, unit: 'pcs' }]} />} /><StockView manage show={(await searchParams).show} items={[item(1, 'Soothing gel', '48'), item(2, 'Face serum 30 ml', '8', true), item(3, 'Sun cream', '0', true), item(4, 'Hair tonic', '27')]}
    moves={[{ id: 1, product: 'Face serum 30 ml', delta: 24, kind: 'receipt', note: 'From supplier', at: '2030-01-01T09:00:00Z' }, { id: 2, product: 'Soothing gel', delta: -2, kind: 'consumption', note: null, at: '2030-01-01T10:00:00Z' }]} /></div></Frame>;
}
