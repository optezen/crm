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

  return (
    <div className="card stack" style={{ borderLeft: '4px solid var(--accent, #2563eb)' }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <span className="badge">Blueprint: {blueprintName}</span>
          <strong>Current Stage: {currentState}</strong>
          {activeSla && <span className="badge">⏱ SLA {activeSla.hours}h</span>}
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {transitions.length === 0 ? (
            <span className="muted" style={{ fontSize: 13 }}>No transitions available for your role in this stage.</span>
          ) : (
            transitions.map((tr) => (
              <button
                key={tr.id}
                type="button"
                className={`btn ${tr.common ? '' : 'primary'}`}
                onClick={() => openTransition(tr)}
              >
                {tr.name} → {tr.to}
              </button>
            ))
          )}
        </div>
      </div>

      {hasPipelineMismatch && (
        <p className="notice" role="status" style={{ margin: 0 }}>
          This blueprint includes a stage that is missing from the lead pipeline. Update the pipeline or blueprint before using that transition.
        </p>
      )}

      {activeTr && (
        <div style={{ borderTop: '1px solid var(--border, #d8dee6)', paddingTop: 12 }} className="stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{activeTr.name}: {currentState} → {activeTr.to}</strong>
            <button type="button" className="btn" onClick={() => setActiveTr(null)}>Cancel</button>
          </div>
          {activeTr.during?.message && <p className="muted" style={{ margin: 0 }}>{activeTr.during.message}</p>}
          {error && <div className="notice" role="alert">{error}</div>}

          {(activeTr.during?.mandatory_fields ?? []).map((f) => (
            <label key={f} className="field">
              <span style={{ textTransform: 'capitalize' }}>{f.replace('_', ' ')} *</span>
              <input
                className="input"
                value={fields[f] ?? ''}
                onChange={(e) => setFields((p) => ({ ...p, [f]: e.target.value }))}
                required
              />
            </label>
          ))}

          {(activeTr.during?.checklist ?? []).length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>Checklist (all required)</span>
              {activeTr.during!.checklist!.map((item) => (
                <label key={item} className="row" style={{ gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={checked.includes(item)}
                    onChange={(e) =>
                      setChecked((p) => (e.target.checked ? [...p, item] : p.filter((x) => x !== item)))
                    }
                  />
                  {item}
                </label>
              ))}
            </div>
          )}

          <label className="field">
            <span>Transition note {activeTr.during?.require_note ? '*' : '(optional)'}</span>
            <textarea
              className="input"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add context for this stage change…"
            />
          </label>

          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn primary" disabled={isPending} onClick={submitTransition}>
              {isPending ? 'Saving…' : `Confirm ${activeTr.name}`}
            </button>
            <button type="button" className="btn" disabled={isPending} onClick={() => setActiveTr(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
