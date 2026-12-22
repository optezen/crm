'use client';
import type { BlueprintDefinition, BlueprintTransition } from '../../lib/blueprints/types';
import { LABEL_W, layoutBlueprint, NODE_H, NODE_W } from '../../lib/builder/blueprintMap';

/** The blueprint as a picture: a box for every stage, a line for every move. Pressing a box or the name on a line opens its settings beside the map. */
export function BlueprintCanvas({ definition, moveId, stage, ruleCount, onMove, onStage }: {
  definition: BlueprintDefinition; moveId: string | null; stage: string | null; ruleCount: (t: BlueprintTransition) => number; onMove: (id: string) => void; onStage: (state: string) => void;
}) {
  const map = layoutBlueprint(definition), byId = new Map(definition.transitions.map(t => [t.id, t])), limits = new Map((definition.slas ?? []).map(s => [s.state, s.hours]));
  const lit = (id: string) => { const t = byId.get(id)!; return id === moveId || (!moveId && stage !== null && (t.from === stage || t.to === stage)); };
  return <div className="bmap-scroll" role="region" aria-label="Blueprint map" tabIndex={0}><div className="bmap" style={{ width: map.width, height: map.height }}>
    <svg width={map.width} height={map.height} aria-hidden="true">
      <defs>{['bm-a', 'bm-b'].map((id, i) => <marker key={id} id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" fill={i ? 'var(--accent)' : 'var(--control)'} /></marker>)}</defs>
      {[...map.edges].sort((a, b) => Number(lit(a.id)) - Number(lit(b.id))).map(e => <path key={e.id} d={e.path} className={lit(e.id) ? 'lit' : undefined} markerEnd={`url(#${lit(e.id) ? 'bm-b' : 'bm-a'})`} />)}
    </svg>
    {map.nodes.map((n, i) => <button key={n.state} type="button" id={`stage-${i}`} className="bmap-node" aria-pressed={stage === n.state} style={{ left: n.x, top: n.y, width: NODE_W, height: NODE_H }} onClick={() => onStage(n.state)}><strong>{n.state}</strong>{limits.has(n.state) && <small>Alert after {limits.get(n.state)} hours</small>}</button>)}
    {map.edges.map(e => { const t = byId.get(e.id)!, n = ruleCount(t); return <button key={e.id} type="button" id={`move-${e.id}`} className="bmap-move" aria-pressed={moveId === e.id} title={`${t.name}: ${t.from} to ${t.to}`} style={{ left: e.x, top: e.y, maxWidth: e.kind === 'next' ? NODE_W : LABEL_W }} onClick={() => onMove(e.id)}><span>{t.name}</span><span className="sr-only">{`, from ${t.from} to ${t.to}${n ? `, ${n} ${n === 1 ? 'rule' : 'rules'}` : ''}`}</span>{n > 0 && <i aria-hidden="true">{n}</i>}</button>; })}
  </div></div>;
}
