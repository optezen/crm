'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { moveDealStageAction } from '../../app/(app)/work/deals/actions';

export interface DealRow {
  id: string;
  title: string;
  amount: number;
  currency: string;
  stage: string;
  win_probability: number;
  expected_close_date: string | null;
  lost_reason?: string | null;
}

const DEAL_STAGES = ['Qualification', 'Discovery', 'Proposal', 'Negotiation', 'Closed Won', 'Closed Lost'];

export function DealsBoard({ deals }: { deals: DealRow[] }) {
  const router = useRouter();
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [isPending, startTransition] = useTransition();
  const [lossPending, setLossPending] = useState<DealRow | null>(null);
  const [lossReason, setLossReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const totalPipeline = deals.filter((d) => d.stage !== 'Closed Lost').reduce((s, d) => s + Number(d.amount || 0), 0);
  const weightedForecast = deals.reduce((s, d) => s + (Number(d.amount || 0) * Number(d.win_probability || 0)) / 100, 0);
  const wonRevenue = deals.filter((d) => d.stage === 'Closed Won').reduce((s, d) => s + Number(d.amount || 0), 0);

  function move(dealId: string, stage: string) {
    if (stage === 'Closed Lost') {
      const deal = deals.find(d => d.id === dealId);
      if (deal) { setLossPending(deal); setLossReason(deal.lost_reason ?? ''); }
      return;
    }
    saveStage(dealId, stage);
  }

  function saveStage(dealId: string, stage: string, reason?: string) {
    setError(null);
    startTransition(async () => {
      const result = await moveDealStageAction(dealId, stage, reason);
      if (!result.ok) { setError(result.error); return; }
      setLossPending(null);
      setLossReason('');
      router.refresh();
    });
  }

  return (
    <div className="stack">
      {error && <p className="err" role="alert">{error}</p>}
      {lossPending && <section className="card stack" role="dialog" aria-modal="true" aria-labelledby="deal-lost-title">
        <h2 id="deal-lost-title" style={{ margin: 0 }}>Close “{lossPending.title}” as lost</h2>
        <p className="muted" style={{ margin: 0 }}>Record why the deal did not close. This will be saved with the deal’s stage history.</p>
        <label className="field">Reason for closing lost
          <textarea className="input" rows={3} maxLength={300} required value={lossReason} onChange={e => setLossReason(e.target.value)} />
        </label>
        <div className="row">
          <button type="button" className="btn primary" disabled={isPending || !lossReason.trim()} onClick={() => saveStage(lossPending.id, 'Closed Lost', lossReason.trim())}>{isPending ? 'Saving…' : 'Close as lost'}</button>
          <button type="button" className="btn" disabled={isPending} onClick={() => { setLossPending(null); setLossReason(''); }}>Cancel</button>
        </div>
      </section>}
      {/* KPI Forecast Strip */}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <div className="card">
          <div className="muted" style={{ fontSize: 12 }}>OPEN + WON PIPELINE</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>₹{totalPipeline.toLocaleString('en-IN')}</div>
        </div>
        <div className="card">
          <div className="muted" style={{ fontSize: 12 }}>WEIGHTED FORECAST</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: '#2563eb' }}>₹{Math.round(weightedForecast).toLocaleString('en-IN')}</div>
        </div>
        <div className="card">
          <div className="muted" style={{ fontSize: 12 }}>CLOSED WON</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: '#16a34a' }}>₹{wonRevenue.toLocaleString('en-IN')}</div>
        </div>
        <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="muted" style={{ fontSize: 12 }}>VIEW</span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className={`btn ${view === 'kanban' ? 'primary' : ''}`} style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setView('kanban')}>Kanban</button>
            <button type="button" className={`btn ${view === 'list' ? 'primary' : ''}`} style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setView('list')}>List</button>
          </div>
        </div>
      </div>

      {view === 'kanban' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(210px, 1fr))', gap: 12, overflowX: 'auto', paddingBottom: 8 }}>
          {DEAL_STAGES.map((st) => {
            const colDeals = deals.filter((d) => d.stage === st);
            const colSum = colDeals.reduce((s, d) => s + Number(d.amount || 0), 0);
            return (
              <div key={st} className="card stack" style={{ padding: 10, background: '#f8fafc', gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 13 }}>{st}</strong>
                  <div className="muted" style={{ fontSize: 11 }}>{colDeals.length} · ₹{colSum.toLocaleString('en-IN')}</div>
                </div>
                {colDeals.map((d) => (
                  <div key={d.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 10 }} className="stack">
                    <Link href={`/work/deals/${d.id}`} style={{ fontWeight: 600, fontSize: 13 }}>{d.title}</Link>
                    <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                      <strong>₹{Number(d.amount).toLocaleString('en-IN')}</strong>
                      <span className="badge">{d.win_probability}%</span>
                    </div>
                    {d.stage === 'Closed Lost' && d.lost_reason && <p className="muted" style={{ margin: 0, fontSize: 12 }}>Lost: {d.lost_reason}</p>}
                    <select
                      aria-label={`Move ${d.title}`}
                      disabled={isPending}
                      value={d.stage}
                      onChange={(e) => move(d.id, e.target.value)}
                      style={{ fontSize: 11, padding: '4px 6px' }}
                    >
                      {DEAL_STAGES.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--line, #e2e8f0)' }}>
                <th style={{ padding: '10px 14px' }}>Deal</th>
                <th style={{ padding: '10px 14px' }}>Amount</th>
                <th style={{ padding: '10px 14px' }}>Stage</th>
                <th style={{ padding: '10px 14px' }}>Probability</th>
                <th style={{ padding: '10px 14px' }}>Expected Close</th>
              </tr>
            </thead>
            <tbody>
              {deals.map((d) => (
                <tr key={d.id} style={{ borderBottom: '1px solid var(--line, #f1f5f9)' }}>
                  <td style={{ padding: '10px 14px', fontWeight: 600 }}><Link href={`/work/deals/${d.id}`}>{d.title}</Link></td>
                  <td style={{ padding: '10px 14px' }}>₹{Number(d.amount).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '10px 14px' }}>{d.stage}</td>
                  <td style={{ padding: '10px 14px' }}>{d.win_probability}%</td>
                  <td style={{ padding: '10px 14px' }}>{d.expected_close_date || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
