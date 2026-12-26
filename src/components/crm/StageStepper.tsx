'use client';
import { useState, useTransition } from 'react';
import { Icon } from '../ui/Icon';
import { isBookingStage } from '../../lib/crm/consult';
import { bulkLeadsAction } from '../../app/(app)/work/leads/actions';
import { ConsultDialog } from './Consult';

/** Moving to a stage. A stage that means "consultation booked" first asks for the day and time. */
function useStageMove(leadId: string) {
  const [pending, start] = useTransition(); const [err, setErr] = useState<string | null>(null); const [ask, setAsk] = useState<string | null>(null);
  const send = async (stage: string) => (await bulkLeadsAction([leadId], { stage }))?.error ?? null;
  const go = (stage: string) => { if (isBookingStage(stage)) { setErr(null); setAsk(stage); } else start(async () => setErr(await send(stage))); };
  const dialog = <ConsultDialog leadId={leadId} open={ask !== null} onClose={() => setAsk(null)} allowLater title={ask ?? 'When is it?'} submit={`Move to ${ask ?? ''}`} after={async () => (ask ? send(ask) : null)} />;
  return { pending, err, go, dialog };
}

/** The pipeline as one row: the current stage is filled, earlier ones have a tick, any stage is one click. */
export function StageStepper({ leadId, stages, current }: { leadId: string; stages: string[]; current: string }) {
  const { pending, err, go, dialog } = useStageMove(leadId);
  const list = [...new Set([...stages, current])]; const at = list.indexOf(current);
  return <div><ol className="stepper" aria-label="Pipeline stage">{list.map((s, i) => <li key={s}>
    <button type="button" disabled={pending} aria-current={s === current ? 'step' : undefined} className={i < at ? 'past' : i === at ? 'now' : ''} onClick={() => { if (s !== current) go(s); }}>{i < at && <Icon name="tick" size={14} />}{s}</button></li>)}</ol>
    {err && <p className="err" role="alert">{err}</p>}{dialog}</div>;
}

/** One press to the stage that comes next. Absent on the last stage. */
export function NextStage({ leadId, stages, current }: { leadId: string; stages: string[]; current: string }) {
  const { pending, err, go, dialog } = useStageMove(leadId);
  const at = stages.indexOf(current), next = at < 0 ? undefined : stages[at + 1]; if (!next) return null;
  return <><button type="button" className="btn primary" disabled={pending} onClick={() => go(next)}>{pending ? 'Moving' : `Move to ${next}`}<Icon name="next" size={15} /></button>
    {err && <span className="err" role="alert">{err}</span>}{dialog}</>;
}
