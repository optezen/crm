'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { BlueprintDefinition, BlueprintRole, BlueprintTransition } from '../../lib/blueprints/types';
import { availableTransitions } from '../../lib/blueprints/validate';
import { executeBlueprintTransitionAction } from '../../app/(app)/builder/blueprints/actions';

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
}) {
  const router = useRouter();
  const [activeTr, setActiveTr] = useState<BlueprintTransition | null>(null);
  const [fields, setFields] = useState<Record<string, string>>(existingFields);
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState<string[]>([]);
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
    setError(null);
  }

  function submitTransition() {
    if (!activeTr) return;
    setError(null);
    startTransition(async () => {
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

  return <section className="card stack" aria-label="Stage">
    <div className="row between">
      <div><span className="muted">Now at</span><h2>{currentState}</h2>{activeSla && <span className="muted small">Move on within {activeSla.hours} hours</span>}</div>
      <div className="row">{transitions.length === 0 ? <span className="muted">No moves are available to you from this stage.</span>
        : transitions.map(tr => <button key={tr.id} type="button" className={`btn big${tr.common ? '' : ' primary'}`} aria-pressed={activeTr ? activeTr.id === tr.id : undefined} onClick={() => openTransition(tr)} title={`${blueprintName}: moves to ${tr.to}`}>{tr.name}</button>)}</div>
    </div>
    {hasPipelineMismatch && <p className="notice" role="status">This blueprint includes a stage that is missing from the lead pipeline. Update the pipeline or the blueprint before using that move.</p>}
    {activeTr && <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 14, maxWidth: 560 }}>
      <div><h3>{activeTr.name}</h3><p className="muted">Moves from {currentState} to {activeTr.to}. {activeTr.during?.message}</p></div>
      {(activeTr.during?.mandatory_fields ?? []).map(f => <div key={f} className="field"><label htmlFor={`bt-${f}`}>{(f[0] ?? '').toUpperCase() + f.slice(1).replaceAll('_', ' ')} (required)</label><input id={`bt-${f}`} className="input" value={fields[f] ?? ''} onChange={e => setFields(p => ({ ...p, [f]: e.target.value }))} required /></div>)}
      {(activeTr.during?.checklist ?? []).length > 0 && <fieldset><legend>Checklist (all required)</legend><div className="stack" style={{ gap: 8 }}>{activeTr.during!.checklist!.map(item => <label key={item} className="row"><input type="checkbox" checked={checked.includes(item)} onChange={e => setChecked(p => (e.target.checked ? [...p, item] : p.filter(x => x !== item)))} />{item}</label>)}</div></fieldset>}
      <div className="field"><label htmlFor="bt-note">Note {activeTr.during?.require_note ? '(required)' : '(optional)'}</label><textarea id="bt-note" className="input" rows={2} value={note} onChange={e => setNote(e.target.value)} /></div>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="row"><button type="button" className="btn primary" disabled={isPending} onClick={submitTransition}>{isPending ? 'Saving…' : `Confirm ${activeTr.name}`}</button><button type="button" className="btn" disabled={isPending} onClick={() => setActiveTr(null)}>Cancel</button></div>
    </div>}
  </section>;
}
