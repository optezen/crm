'use client';
import type { BlueprintDefinition } from '../../lib/blueprints/types';

/** Zoho-style visual state-transition flow overview for BlueprintStudio. Clicking any transition selects it for editing. */
export function BlueprintCanvas({
  definition,
  selectedTransitionId,
  onSelectTransition,
}: {
  definition: BlueprintDefinition;
  selectedTransitionId: string | null;
  onSelectTransition: (id: string) => void;
}) {
  const common = definition.transitions.filter(t => t.common);
  const slaByState = new Map((definition.slas ?? []).map(s => [s.state, s]));

  return (
    <section className="card stack" aria-label="Blueprint visual flow" style={{ background: 'var(--sunken)', gap: 12 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <strong className="small">Process Flow Map ({definition.states.length} states · {definition.transitions.length} transitions)</strong>
        {common.length > 0 && (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span className="small muted">Common [C]:</span>
            {common.map(tr => (
              <button
                key={tr.id}
                type="button"
                className={`btn sm${selectedTransitionId === tr.id ? ' primary' : ''}`}
                onClick={() => onSelectTransition(tr.id)}
              >
                {tr.name} → {tr.to} [C]
              </button>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 4, alignItems: 'flex-start' }}>
        {definition.states.map((st, idx) => {
          const outgoing = definition.transitions.filter(t => !t.common && t.from === st);
          const sla = slaByState.get(st);
          return (
            <div key={st} className="row" style={{ alignItems: 'flex-start', gap: 10, flex: 'none' }}>
              <div className="card stack" style={{ minWidth: 185, maxWidth: 220, padding: 12, gap: 8, background: 'var(--surface)' }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 13.5 }}>{st}</strong>
                  {sla && <span className="badge" title={sla.message}>{sla.hours}h SLA</span>}
                </div>
                {outgoing.length === 0 ? (
                  <span className="small muted">Terminal / no direct moves</span>
                ) : (
                  <div className="stack" style={{ gap: 5 }}>
                    {outgoing.map(tr => (
                      <button
                        key={tr.id}
                        type="button"
                        className={`btn sm${selectedTransitionId === tr.id ? ' primary' : ''}`}
                        style={{ justifyContent: 'space-between', textAlign: 'left', fontSize: 12 }}
                        onClick={() => onSelectTransition(tr.id)}
                      >
                        <span>{tr.name}</span>
                        <span className="muted">→ {tr.to}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {idx < definition.states.length - 1 && (
                <span aria-hidden="true" className="muted" style={{ alignSelf: 'center', fontSize: 18 }}>→</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
