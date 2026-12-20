'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { logQueueOutcomeAction } from '../../app/(app)/work/leads/queue/actions';

export interface QueueLead {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  stage: string;
  source: string;
  summary: string | null;
  lead_score: number;
  call_attempts: number;
  last_called_at: string | null;
}

const CALL_OUTCOMES: {
  label: string;
  outcome: 'answered' | 'no_answer' | 'voicemail' | 'busy' | 'wrong_number' | 'meeting_booked';
  stage: string;
  defaultFollowup: number | null;
  primary?: boolean;
}[] = [
  { label: 'Call Attempt 1 (No Answer)', outcome: 'no_answer', stage: 'Call Attempt 1', defaultFollowup: 1 },
  { label: 'Call Attempt 2 (No Answer)', outcome: 'no_answer', stage: 'Call Attempt 2', defaultFollowup: 1 },
  { label: 'Call Attempt 3 (No Answer)', outcome: 'no_answer', stage: 'Call Attempt 3', defaultFollowup: 2 },
  { label: 'Connected', outcome: 'answered', stage: 'Connected', defaultFollowup: 2, primary: true },
  { label: 'Interested / Qualified', outcome: 'meeting_booked', stage: 'Interested', defaultFollowup: 1, primary: true },
  { label: 'Not Interested', outcome: 'answered', stage: 'Not Interested', defaultFollowup: null },
];

export function CallingQueue({ initialLeads }: { initialLeads: QueueLead[] }) {
  const router = useRouter();
  const [queue, setQueue] = useState<QueueLead[]>(initialLeads);
  const [idx, setIdx] = useState(0);
  const [notes, setNotes] = useState('');
  const [followupDays, setFollowupDays] = useState<string>('auto');
  const [completedCount, setCompletedCount] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const current = queue[idx] ?? null;

  function handleOutcome(btn: (typeof CALL_OUTCOMES)[number]) {
    if (!current) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const days = followupDays === 'auto' ? btn.defaultFollowup : followupDays === 'none' ? null : Number(followupDays);
    startTransition(async () => {
      const res = await logQueueOutcomeAction({
        leadId: current.id,
        outcome: btn.outcome,
        nextStage: btn.stage,
        notes: notes.trim() || `${btn.label} logged from Calling Queue`,
        followupDays: days,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCompletedCount((c) => c + 1);
      setStatusMsg(`Logged "${btn.label}" for ${current.full_name} → stage: ${res.stage ?? btn.stage}.`);
      setNotes('');
      const remaining = queue.filter((l) => l.id !== current.id);
      setQueue(remaining);
      setIdx(0);
      if (remaining.length === 0) router.refresh();
    });
  }

  function skipLead() {
    if (queue.length <= 1) return;
    setIdx((i) => (i + 1) % queue.length);
    setNotes('');
  }

  if (!current) {
    return (
      <div className="card stack">
        <h2>Queue complete</h2>
        <p className="muted">
          You completed {completedCount} call{completedCount === 1 ? '' : 's'} in this session. No open leads remain in your priority queue.
        </p>
        <div className="row" style={{ gap: 8 }}>
          <Link href="/work/leads" className="btn primary">Back to Leads</Link>
          <button type="button" className="btn" onClick={() => router.refresh()}>Reload Queue</button>
        </div>
      </div>
    );
  }

  const wa = current.phone ? `https://wa.me/${current.phone.replace(/\D/g, '')}` : null;

  return (
    <div className="stack" style={{ gap: 14 }}>
      {/* Session Strip */}
      <div className="card row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <span className="badge done">Priority Queue</span>
          <strong>{idx + 1} of {queue.length} open leads</strong>
          <span className="muted">· {completedCount} logged this session</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn" disabled={queue.length <= 1 || isPending} onClick={skipLead}>
            Skip to next →
          </button>
          <Link href={`/work/leads/${current.id}`} className="btn">Open Full Record</Link>
        </div>
      </div>

      {statusMsg && <div className="notice" role="status">{statusMsg}</div>}
      {errorMsg && <div className="notice" role="alert">{errorMsg}</div>}

      {/* Active Lead Focus Card */}
      <div className="card stack" style={{ gap: 16 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0 }}>{current.full_name}</h2>
              <span className="badge done">Score {current.lead_score}/100</span>
              <span className="badge">{current.stage}</span>
              <span className="badge">Attempts: {current.call_attempts}</span>
            </div>
            <p className="muted" style={{ margin: '6px 0 0' }}>
              Source: {current.source} {current.phone ? `· ${current.phone}` : ''} {current.email ? `· ${current.email}` : ''}
            </p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {current.phone && <a href={`tel:${current.phone}`} className="btn primary">Call {current.phone}</a>}
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn">WhatsApp</a>}
            {current.email && <a href={`mailto:${current.email}`} className="btn">Email</a>}
          </div>
        </div>

        {current.summary && (
          <div style={{ padding: '10px 12px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--line)' }}>
            <div className="muted" style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Lead Notes / Context</div>
            <div>{current.summary}</div>
          </div>
        )}

        <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: 2, minWidth: 240 }}>
            <span>Call Outcome Notes</span>
            <input
              className="input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What happened on the call? (e.g. asked to call back after 2 days)"
            />
          </label>
          <label className="field" style={{ flex: 1, minWidth: 160 }}>
            <span>Auto Follow-Up Task</span>
            <select className="input" value={followupDays} onChange={(e) => setFollowupDays(e.target.value)}>
              <option value="auto">Automatic (recommended)</option>
              <option value="0">Today</option>
              <option value="1">Tomorrow (+1 day)</option>
              <option value="2">In 2 days (+2 days)</option>
              <option value="7">In 1 week (+7 days)</option>
              <option value="none">No follow-up task</option>
            </select>
          </label>
        </div>

        {/* 1-Click Transition Buttons */}
        <div className="stack" style={{ gap: 8 }}>
          <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>
            LOG OUTCOME & MOVE TO NEXT LEAD (also triggers Blueprint / Delayed Workflows)
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {CALL_OUTCOMES.map((btn) => (
              <button
                key={btn.label}
                type="button"
                disabled={isPending}
                className={`btn ${btn.primary ? 'primary' : ''}`}
                onClick={() => handleOutcome(btn)}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
