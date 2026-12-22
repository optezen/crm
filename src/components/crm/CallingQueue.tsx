'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon, Tile, type IconName, type Tone } from '../ui/Icon';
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

type Outcome = { label: string; note: string; icon: IconName; tone: Tone; outcome: 'answered' | 'no_answer' | 'voicemail' | 'busy' | 'wrong_number' | 'meeting_booked'; stage: string; defaultFollowup: number | null };
/** "No answer" is one button. Which attempt this was comes from the lead: one more than its last attempt, up to three. */
const noAnswer = (l: QueueLead): Outcome => {
  const n = Math.min(3, Math.max(Number(/^Call Attempt (\d)$/.exec(l.stage)?.[1] ?? 0), l.call_attempts) + 1);
  return { label: 'No answer', note: n === 3 ? 'Try again in 2 days' : 'Try again tomorrow', icon: 'phone', tone: 'wait', outcome: 'no_answer', stage: `Call Attempt ${n}`, defaultFollowup: n === 3 ? 2 : 1 };
};
const outcomes = (l: QueueLead): Outcome[] => [
  { label: 'Interested', note: 'Call back tomorrow', icon: 'sun', tone: 'good', outcome: 'meeting_booked', stage: 'Interested', defaultFollowup: 1 },
  { label: 'We talked', note: 'Call back in 2 days', icon: 'message', tone: 'blue', outcome: 'answered', stage: 'Connected', defaultFollowup: 2 },
  noAnswer(l),
  { label: 'Not interested', note: 'No more calls', icon: 'close', tone: 'bad', outcome: 'answered', stage: 'Not Interested', defaultFollowup: null },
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

  function handleOutcome(btn: Outcome) {
    if (!current) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const days = followupDays === 'auto' ? btn.defaultFollowup : followupDays === 'none' ? null : Number(followupDays);
    startTransition(async () => {
      const res = await logQueueOutcomeAction({
        leadId: current.id,
        outcome: btn.outcome,
        nextStage: btn.stage,
        notes: notes.trim() || `${btn.label} logged from the call list`,
        followupDays: days,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCompletedCount((c) => c + 1);
      setStatusMsg(`Saved. ${current.full_name} is now in ${res.stage ?? btn.stage}.`);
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

  if (!current) return <div className="card empty-state">{completedCount > 0 && <Tile icon="tick" tone="good" size="lg" />}
    <strong>{completedCount > 0 ? 'All done' : 'Nobody to call'}</strong>
    <p>{completedCount > 0 ? `You finished ${completedCount} ${completedCount === 1 ? 'call' : 'calls'}.` : 'New leads show up here by themselves.'}</p>
    <div className="row"><Link href="/work/leads" className="btn primary">See all leads</Link><button type="button" className="btn" onClick={() => router.refresh()}>Check again</button></div></div>;

  const wa = current.phone ? `https://wa.me/${current.phone.replace(/\D/g, '')}` : null;
  return <div className="stack call">
    {statusMsg && <p className="ok" role="status">{statusMsg}</p>}
    {errorMsg && <p className="err" role="alert">{errorMsg}</p>}
    <section className="card stack" aria-label="Call this person">
      <div className="row between"><span className="muted">{queue.length} {queue.length === 1 ? 'person' : 'people'} to call{completedCount > 0 && `, ${completedCount} done`}</span>
        <button type="button" className="btn quiet" disabled={queue.length <= 1 || isPending} onClick={skipLead}>Skip<Icon name="next" /></button></div>
      <div><h2 className="call-name"><Link href={`/work/leads/${current.id}`}>{current.full_name}</Link></h2>
        <p className="muted">{current.stage}{current.call_attempts > 0 && `, called ${current.call_attempts} ${current.call_attempts === 1 ? 'time' : 'times'} before`}</p></div>
      {current.summary && <p className="call-about">{current.summary}</p>}
      <div className="row">
        {current.phone ? <a href={`tel:${current.phone}`} className="btn primary big"><Icon name="phone" size={22} />Call {current.phone}</a> : <span className="muted">No phone number saved</span>}
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn big"><Icon name="message" size={22} />WhatsApp</a>}
        {current.email && <a href={`mailto:${current.email}`} className="btn big"><Icon name="mail" size={22} />Email</a>}
      </div>
    </section>
    <section className="stack" aria-label="What happened?"><h2>What happened?</h2>
      <div className="actions">{outcomes(current).map(o => <button key={o.label} type="button" disabled={isPending} className={`action t-${o.tone}`} onClick={() => handleOutcome(o)}><Tile icon={o.icon} tone={o.tone} size="lg" /><span><strong>{o.label}</strong><small>{followupDays === 'auto' ? o.note : 'Save and go to the next person'}</small></span></button>)}</div>
      <details><summary>Add a note or change when to call back</summary><div className="form-grid" style={{ marginTop: 14 }}>
        <div className="field"><label htmlFor="q-note">Note</label><input id="q-note" className="input" value={notes} maxLength={1000} onChange={e => setNotes(e.target.value)} placeholder="Asked me to call after lunch" /></div>
        <div className="field"><label htmlFor="q-when">Call back</label><select id="q-when" className="input" value={followupDays} onChange={e => setFollowupDays(e.target.value)}><option value="auto">Choose for me</option><option value="0">Today</option><option value="1">Tomorrow</option><option value="2">In 2 days</option><option value="7">In 1 week</option><option value="none">Do not remind me</option></select></div>
      </div></details>
    </section>
  </div>;
}
