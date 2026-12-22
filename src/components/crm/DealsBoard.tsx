'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { moveDealStageAction } from '../../app/(app)/work/deals/actions';
import { forecastLabel, formatDeal } from '../../lib/crm/forecast';
import { day } from '../../lib/crm/money';
import { Dialog } from '../ui/Dialog';

export interface DealRow { id: string; title: string; amount: number; currency: string; stage: string; win_probability: number; expected_close_date: string | null; lost_reason?: string | null }

const DEAL_STAGES = ['Qualification', 'Discovery', 'Proposal', 'Negotiation', 'Closed Won', 'Closed Lost'];
const TONE: Record<string, string> = { Qualification: 'var(--aqua)', Discovery: 'var(--sky)', Proposal: 'var(--blue)', Negotiation: 'var(--navy)', 'Closed Won': 'var(--green)', 'Closed Lost': 'var(--red)' };

export function DealsBoard({ deals }: { deals: DealRow[] }) {
  const router = useRouter(); const [view, setView] = useState<'board' | 'list'>('board'); const [isPending, startTransition] = useTransition();
  const [lossPending, setLossPending] = useState<DealRow | null>(null); const [lossReason, setLossReason] = useState(''); const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null); const [over, setOver] = useState<string | null>(null);
  const sum = (list: DealRow[], m: Parameters<typeof forecastLabel>[1]) => { const t = forecastLabel(list, m); return t === '—' ? '0' : t; };
  const open = deals.filter(d => !d.stage.startsWith('Closed')), won = deals.filter(d => d.stage === 'Closed Won');

  function move(dealId: string, stage: string) {
    const deal = deals.find(d => d.id === dealId); if (!deal || deal.stage === stage) return;
    if (stage === 'Closed Lost') { setLossPending(deal); setLossReason(deal.lost_reason ?? ''); return; }
    saveStage(dealId, stage);
  }
  function saveStage(dealId: string, stage: string, reason?: string) {
    setError(null);
    startTransition(async () => {
      const result = await moveDealStageAction(dealId, stage, reason);
      if (!result.ok) { setError(result.error); return; }
      setLossPending(null); setLossReason(''); router.refresh();
    });
  }
  const stageSelect = (d: DealRow) => <select aria-label={`Move ${d.title}`} disabled={isPending} value={d.stage} onChange={e => move(d.id, e.target.value)}>{DEAL_STAGES.map(s => <option key={s}>{s}</option>)}</select>;

  return <div className="stack">
    <div className="lt-card deal-strip">
      <dl><div><dt>Open deals</dt><dd>{sum(deals, 'pipeline')}<small>{open.length} {open.length === 1 ? 'deal' : 'deals'}</small></dd></div>
        <div><dt>Likely to come in</dt><dd>{sum(deals, 'weighted')}<small>Open deals times their chance</small></dd></div>
        <div><dt>Won</dt><dd>{sum(deals, 'won')}<small>{won.length} {won.length === 1 ? 'deal' : 'deals'}</small></dd></div></dl>
      <div className="seg" role="group" aria-label="Deal view">{(['board', 'list'] as const).map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v === 'board' ? 'Board' : 'List'}</button>)}</div>
    </div>
    {error && !lossPending && <p className="err" role="alert">{error}</p>}

    {view === 'board' ? <div className="kanban deal-board">{DEAL_STAGES.map(st => { const col = deals.filter(d => d.stage === st); return <section key={st} className={`kanban-col${over === st ? ' over' : ''}`} style={{ ['--stage' as string]: TONE[st] }} aria-label={`${st}, ${col.length} deals`}
      onDragOver={e => { e.preventDefault(); setOver(st); }} onDragLeave={() => setOver(o => (o === st ? null : o))} onDrop={e => { e.preventDefault(); setOver(null); if (drag) move(drag, st); setDrag(null); }}>
      <div className="row between"><strong>{st}</strong><span className="tag">{col.length}</span></div>
      {col.length > 0 && <span className="muted small num" style={{ padding: '0 2px' }}>{forecastLabel(col, 'total')}</span>}
      {col.map(d => <div key={d.id} className="kanban-card" draggable onDragStart={e => { setDrag(d.id); e.dataTransfer.setData('text/plain', d.id); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setDrag(null); setOver(null); }}>
        <Link href={`/work/deals/${d.id}`}>{d.title}</Link>
        <div className="row between"><span className="num">{formatDeal(d)}</span><span className="muted small">{d.win_probability}%</span></div>
        {d.expected_close_date && !st.startsWith('Closed') && <span className="muted small">Closes {day(d.expected_close_date)}</span>}
        {st === 'Closed Lost' && d.lost_reason && <span className="muted small">{d.lost_reason}</span>}
        {stageSelect(d)}
      </div>)}
      {col.length === 0 && <span className="muted small" style={{ padding: '0 2px' }}>No deals</span>}
    </section>; })}</div>
      : <div className="table-wrap" role="region" aria-label="Deals" tabIndex={0}><table className="lt-table"><thead><tr><th scope="col">Deal</th><th scope="col" className="right">Amount</th><th scope="col">Stage</th><th scope="col" className="right">Probability</th><th scope="col">Expected close</th></tr></thead>
        <tbody>{deals.map(d => <tr key={d.id}><td><Link href={`/work/deals/${d.id}`}>{d.title}</Link></td><td className="right">{formatDeal(d)}</td><td>{stageSelect(d)}</td><td className="right">{d.win_probability}%</td><td>{d.expected_close_date ? day(d.expected_close_date) : <span className="muted">Not set</span>}</td></tr>)}</tbody></table>
        {deals.length === 0 && <p className="empty">No deals yet.</p>}</div>}

    <Dialog open={!!lossPending} onClose={() => { setLossPending(null); setLossReason(''); setError(null); }} label="Close deal as lost">{lossPending && <>
      <h2>Close “{lossPending.title}” as lost</h2>
      <div className="field"><label htmlFor="loss-reason">Why was it lost?</label><textarea id="loss-reason" className="input" rows={3} maxLength={300} required value={lossReason} onChange={e => setLossReason(e.target.value)} /><span className="hint">Saved in the deal history.</span></div>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="row"><button type="button" className="btn primary" disabled={isPending || !lossReason.trim()} onClick={() => saveStage(lossPending.id, 'Closed Lost', lossReason.trim())}>{isPending ? 'Saving…' : 'Close as lost'}</button>
        <button type="button" className="btn" disabled={isPending} onClick={() => { setLossPending(null); setLossReason(''); setError(null); }}>Cancel</button></div></>}</Dialog>
  </div>;
}
