'use client';
import { useState, useTransition } from 'react';
import { Icon } from '../ui/Icon';
import { bulkLeadsAction } from '../../app/(app)/work/leads/actions';

/** The pipeline as one row: the current stage is filled, earlier ones have a tick, any stage is one click. */
export function StageStepper({ leadId, stages, current }: { leadId: string; stages: string[]; current: string }) {
  const [pending, start] = useTransition(); const [err, setErr] = useState<string | null>(null);
  const list = [...new Set([...stages, current])]; const at = list.indexOf(current);
  return <div><ol className="stepper" aria-label="Pipeline stage">{list.map((s, i) => <li key={s}>
    <button type="button" disabled={pending} aria-current={s === current ? 'step' : undefined} className={i < at ? 'past' : i === at ? 'now' : ''} onClick={() => { if (s !== current) start(async () => { const r = await bulkLeadsAction([leadId], { stage: s }); setErr(r?.error ?? null); }); }}>{i < at && <Icon name="tick" size={14} />}{s}</button></li>)}</ol>
    {err && <p className="err" role="alert">{err}</p>}</div>;
}

/** One press to the stage that comes next. Absent on the last stage. */
export function NextStage({ leadId, stages, current }: { leadId: string; stages: string[]; current: string }) {
  const [pending, start] = useTransition(); const [err, setErr] = useState<string | null>(null);
  const at = stages.indexOf(current), next = at < 0 ? undefined : stages[at + 1]; if (!next) return null;
  return <><button type="button" className="btn primary" disabled={pending} onClick={() => start(async () => { const r = await bulkLeadsAction([leadId], { stage: next }); setErr(r?.error ?? null); })}>{pending ? 'Moving' : `Move to ${next}`}<Icon name="next" size={15} /></button>
    {err && <span className="err" role="alert">{err}</span>}</>;
}
