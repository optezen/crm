import { Frame } from '../fixture';
import { LabelSheet } from '../../../components/ops/LabelSheet';
// Sample data only.
export default function Page() {
  return <Frame><LabelSheet start="p1" currency="INR" items={[['p1', 'Soothing gel', '250'], ['p2', 'Face serum 30 ml', '500'], ['p3', 'Sun cream SPF 50 with a rather long name', '750'], ['p4', 'Hair tonic', '1000']].map(([id, name, price], i) => ({ id: id!, name: name!, sku: `SKU-${i + 1}`, price: price! }))} /></Frame>;
}
