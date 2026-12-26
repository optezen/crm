'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { BlueprintDefinition, BlueprintRole, BlueprintTransition } from '../../lib/blueprints/types';
import { availableTransitions } from '../../lib/blueprints/validate';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { isBookingStage } from '../../lib/crm/consult';
import { bookConsultation } from '../../app/(app)/work/leads/consult-actions';
import { ConsultFields, consultReady, emptyConsult } from './Consult';
import { executeBlueprintTransitionAction } from '../../app/(app)/builder/blueprints/actions';

const FIELD_WORDS: Record<string, string> = { summary: 'What they need', assigned_to: 'Who will look after this lead?' };

/** Where the lead is now and the only ways on from here. Pressing one opens a small form with what that step asks for. */
export function BlueprintTransitionBar({
  blueprintId,
  blueprintName,
  definition,
  recordId,
  currentState,
  userRole,
  isOwner,
  existingFields,
  allowedStates,
  owners,
}: {
  blueprintId: string;
  blueprintName: string;
  definition: BlueprintDefinition;
  recordId: string;
  currentState: string;
  userRole: BlueprintRole;
  isOwner: boolean;
  existingFields: Record<string, string>;
  allowedStates: readonly string[];
  owners?: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [activeTr, setActiveTr] = useState<BlueprintTransition | null>(null);
  const [fields, setFields] = useState<Record<string, string>>(existingFields);
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState<string[]>([]);
  const [consult, setConsult] = useState(emptyConsult);
  const [booked, setBooked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const configuredTransitions = availableTransitions(definition, currentState, userRole, isOwner);
  const transitions = availableTransitions(definition, currentState, userRole, isOwner, allowedStates);
  const hasPipelineMismatch = configuredTransitions.some((transition) => !allowedStates.includes(transition.to));
  const activeSla = definition.slas?.find((s) => s.state === currentState);

  function openTransition(tr: BlueprintTransition) {
    setActiveTr(tr);
    setFields(existingFields);
    setNote('');
    setChecked([]);
    setConsult(emptyConsult);
    setBooked(false);
    setError(null);
  }

  function submitTransition() {
    if (!activeTr) return;
    setError(null);
    startTransition(async () => {
      if (asksTime && !consult.later && !booked) {
        const { later: _, ...choice } = consult;
        const b = await bookConsultation({ leadId: recordId, ...choice });
        if (!b.ok) { setError(b.error); return; }
        setBooked(true);
      }
      const res = await executeBlueprintTransitionAction({
        blueprintId,
        recordId,
        transitionId: activeTr.id,
        fields,
        note,
        checklist: checked,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setActiveTr(null);
      router.refresh();
    });
  }

  const asksTime = !!activeTr && activeTr.to !== currentState && isBookingStage(activeTr.to);
  const blocked = (asksTime && !consultReady(consult)) || activeTr && (activeTr.during?.mandatory_fields ?? []).some(f => !fields[f]?.trim()) || Boolean(activeTr?.during?.require_note && !note.trim()) || (activeTr?.during?.checklist ?? []).some(x => !checked.includes(x));
  return (
    <section className="bp-bar" aria-label="Blueprint state and transitions">
      <div className="bp-row">
        <span className="bp-lbl">Current state</span>
        <div className="bp-val">
          <strong>{currentState}</strong>
          <span className="badge">{blueprintName}</span>
          {activeSla && <span className="badge warn">Move within {activeSla.hours} {activeSla.hours === 1 ? 'hour' : 'hours'}</span>}
        </div>
      </div>
      <div className="bp-row">
        <span className="bp-lbl">Transitions</span>
        <div className="bp-moves">
          {transitions.length === 0 ? (
            <span className="muted">No transitions available from {currentState} for your role.</span>
          ) : (
            transitions.map(tr => (
              <button
                key={tr.id}
                type="button"
                className="btn primary sm"
                aria-haspopup="dialog"
                onClick={() => openTransition(tr)}
                title={tr.to === currentState ? `Stays in ${tr.to}` : `Moves to ${tr.to}`}
              >
                {tr.name}
              </button>
            ))
          )}
        </div>
      </div>
      {hasPipelineMismatch && <p className="notice" role="status">One transition leads to a stage that your pipeline does not have. Fix the pipeline or the blueprint to use it.</p>}

      <Dialog open={!!activeTr} onClose={() => { if (!isPending) setActiveTr(null); }} label={activeTr?.name ?? 'Move'}>{activeTr && <>
        <div className="dlg-head"><h2>{activeTr.name}</h2><button type="button" className="btn quiet icon-only" aria-label="Close" disabled={isPending} onClick={() => setActiveTr(null)}><Icon name="close" /></button></div>
        {activeTr.to === currentState ? <p className="bp-path">Stays in <span className="badge accent">{activeTr.to}</span></p> : <p className="bp-path"><span className="badge">{currentState}</span><Icon name="next" size={15} /><span className="badge accent">{activeTr.to}</span></p>}
        {activeTr.during?.message && <p className="muted">{activeTr.during.message}</p>}
        {(activeTr.during?.mandatory_fields ?? []).map(f => { const set = (v: string) => setFields(p => ({ ...p, [f]: v })); return <div key={f} className="field">
          <label htmlFor={`bt-${f}`}>{FIELD_WORDS[f] ?? (f[0] ?? '').toUpperCase() + f.slice(1).replaceAll('_', ' ')}</label>
          {f === 'assigned_to' && owners?.length ? <select id={`bt-${f}`} className="input" value={fields[f] ?? ''} onChange={e => set(e.target.value)} required><option value="">Choose a person</option>{owners.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
            : f === 'summary' ? <textarea id={`bt-${f}`} className="input" rows={2} value={fields[f] ?? ''} onChange={e => set(e.target.value)} required />
            : <input id={`bt-${f}`} className="input" value={fields[f] ?? ''} onChange={e => set(e.target.value)} required />}</div>; })}
        {(activeTr.during?.checklist ?? []).length > 0 && <fieldset className="bp-checks"><legend>Tick these off first</legend>{activeTr.during!.checklist!.map(x => <label key={x} className="chk"><input type="checkbox" checked={checked.includes(x)} onChange={e => setChecked(p => (e.target.checked ? [...p, x] : p.filter(y => y !== x)))} />{x}</label>)}</fieldset>}
        {asksTime && <ConsultFields value={consult} onChange={setConsult} />}
        <div className="field"><label htmlFor="bt-note">{activeTr.during?.require_note ? 'Note' : 'Note (optional)'}</label><textarea id="bt-note" className="input" rows={2} value={note} onChange={e => setNote(e.target.value)} /></div>
        {activeTr.after?.create_task && <p className="muted small">This also adds a to-do: {activeTr.after.create_task.title}.</p>}
        {error && <p className="err" role="alert">{error}</p>}
        <div className="row"><button type="button" className="btn primary" disabled={isPending || blocked} onClick={submitTransition}>{isPending ? 'Saving' : activeTr.to === currentState ? `Stay in ${activeTr.to}` : `Move to ${activeTr.to}`}</button><button type="button" className="btn" disabled={isPending} onClick={() => setActiveTr(null)}>Cancel</button></div>
      </>}</Dialog>
    </section>
  );
}
