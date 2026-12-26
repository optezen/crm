import type { ReactNode } from 'react';
import type { itemTrend } from '../../lib/operations/metrics';
import { money } from '../../lib/operations/format';
import { Card } from '../ui/Card';
import { PageHeader } from '../ui/PageHeader';
import { CountUp } from './CountUp';
import { LiveRefresh } from './LiveRefresh';
import { MovesList, type Move } from './MovesList';
import { LevelLine } from './OpsCharts';
import { QrCode } from './QrCode';

export type ItemFacts = { name: string; sku: string; unit: string; price: string | null; onHand: number; low: boolean; tracked: boolean; active: boolean; warnAt: string | null };
/** One item: what is left, how it moved this month, where it is kept, its history and its QR code. */
export function ItemView({ item, trend, places, moves, currency, actions, printHref }: { item: ItemFacts; trend: ReturnType<typeof itemTrend>; places: { name: string; quantity: number }[]; moves: Move[]; currency: string; actions?: ReactNode; printHref: string }) {
  const tone = !item.tracked ? undefined : item.onHand <= 0 ? 'danger-text' : item.low ? 'warn-text' : undefined;
  const tile = (label: string, value: ReactNode, note: ReactNode, cls?: string) => <div className="num-tile"><span className="nt-l">{label}</span><strong className={cls}>{value}</strong><small>{note}</small></div>;
  return <div className="stack">
    <PageHeader back={{ href: '/work/inventory', label: 'Stock' }} title={item.name} description={`${item.sku}${item.price == null ? '' : `, ${money(item.price, currency)} for one`}${item.active ? '' : ', not used'}`} actions={<><LiveRefresh />{actions}</>} />
    {item.tracked && <div className="num-tiles">
      {tile('In stock', <CountUp value={item.onHand} />, item.onHand <= 0 ? 'None left' : item.low ? `${item.unit}, running low` : item.unit, tone)}
      {tile('Came in', <CountUp value={trend.came} />, 'Last 30 days')}
      {tile('Went out', <CountUp value={trend.went} />, 'Last 30 days')}
      {tile('Will last', trend.daysLeft == null ? '-' : <><CountUp value={trend.daysLeft} /> {trend.daysLeft === 1 ? 'day' : 'days'}</>, trend.daysLeft == null ? (item.onHand <= 0 ? 'Nothing left to use' : 'Not used in the last 30 days') : 'At the speed of the last 30 days')}
    </div>}
    <div className="ops-item"><div className="stack">
      {item.tracked && <Card title="In stock, last 30 days"><LevelLine data={trend.points.map(p => ({ key: p.key, label: p.label, value: p.left }))} name="In stock" format={{ unit: item.unit }} /></Card>}
      <Card title="History"><MovesList moves={moves} /></Card>
    </div><div className="stack">
      <Card title="QR code"><div className="qr-card"><QrCode value={item.sku} label={`QR code for ${item.name}`} /><strong>{item.sku}</strong><small className="muted">Stick it on the shelf or box. Scan it on the Stock page or while making a bill.</small><a className="btn" href={printHref}>Print labels</a></div></Card>
      {item.tracked && <Card title="Where it is">{places.length === 0 ? <p className="muted">None in any place.</p> : <ul className="item-rows">{places.map(p => <li key={p.name}><span>{p.name}</span><b className="num">{p.quantity} {item.unit}</b></li>)}</ul>}</Card>}
    </div></div>
  </div>;
}
