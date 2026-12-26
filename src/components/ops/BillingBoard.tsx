import Link from 'next/link';
import type { ReactNode } from 'react';
import { money } from '../../lib/operations/format';
import type { BillingMetrics } from '../../lib/operations/metrics';
import { Card } from '../ui/Card';
import { CountUp } from './CountUp';
import { AgeBar, Delta, PairBars, RankList } from './OpsCharts';

const bills = (n: number) => `${n} ${n === 1 ? 'bill' : 'bills'}`;
/** Money to collect, money that came in, six months side by side, and who owes how late. */
export function BillingBoard({ m, names, show }: { m: BillingMetrics; names: Map<string, string>; show: string }) {
  const tile = (label: string, value: number, note: ReactNode, key?: string, tone?: string) => {
    const inner = <><span className="nt-l">{label}</span><strong className={value > 0 ? tone : undefined}><CountUp value={value} currency={m.currency} /></strong><small>{note}</small></>;
    return key ? <Link className="num-tile" href={show === key ? '/work/billing' : `/work/billing?show=${key}`} aria-current={show === key ? 'true' : undefined}>{inner}</Link> : <div className="num-tile">{inner}</div>;
  };
  const than = 'vs the same days last month';
  return <>
    <div className="num-tiles">
      {tile('To collect', m.toCollect, m.unpaid ? `From ${bills(m.unpaid)}` : 'Nobody owes you money', 'unpaid')}
      {tile('Overdue', m.overdue, m.late ? `${bills(m.late)} past the due date` : 'Nothing is late', 'late', 'danger-text')}
      {tile('Collected this month', m.collected, <Delta value={m.collectedChange} than={than} />)}
      {tile('Billed this month', m.billed, <Delta value={m.billedChange} than={than} />)}
    </div>
    {show === 'all' && <div className="ops-duo">
      <Card title="Billed and collected, last 6 months"><PairBars data={m.months.map(x => ({ key: x.key, label: x.label, a: x.billed, b: x.collected }))} a="Billed" b="Collected" format={{ currency: m.currency }} /></Card>
      <Card title="Who owes, and how late">{m.toCollect > 0 ? <><AgeBar parts={m.ageing} currency={m.currency} />
        <RankList empty="" rows={m.owing.map(o => ({ key: o.contactId ?? 'none', name: o.contactId ? names.get(o.contactId) ?? 'Customer' : 'No customer', note: `${bills(o.bills)}${o.oldest > 0 ? `, oldest ${o.oldest} ${o.oldest === 1 ? 'day' : 'days'} late` : ''}`, value: o.amount, text: money(String(o.amount), m.currency) }))} /></> : <p className="muted">Every bill is paid.</p>}</Card>
    </div>}
    {m.otherCurrencies > 0 && <p className="muted small">These figures are in {m.currency}. {bills(m.otherCurrencies)} in another currency {m.otherCurrencies === 1 ? 'is' : 'are'} listed below but not added in.</p>}
  </>;
}
