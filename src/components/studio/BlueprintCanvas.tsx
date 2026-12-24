'use client';
import { useEffect, useRef, useState } from 'react';
import type { BlueprintDefinition } from '../../lib/blueprints/types';
import { layoutBlueprint, NODE_H, NODE_W } from '../../lib/builder/blueprintMap';

/** The whole blueprint at a glance. Pressing a stage opens it in the editor below; nothing is changed here. */
export function BlueprintCanvas({ definition, stage, onStage }: { definition: BlueprintDefinition; stage: string | null; onStage: (state: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(900);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(([e]) => { const w = Math.floor(e!.contentRect.width); if (w) setWidth(w); }); ro.observe(el); return () => ro.disconnect(); }, []);
  const map = layoutBlueprint(definition, width), next = new Set(definition.transitions.filter(t => !t.common && t.from === stage).map(t => t.to)), always = new Set(definition.transitions.filter(t => t.common).map(t => t.to));
  const mark = (l: { from: string; goal: boolean }) => (l.from === stage ? 'ln-lit' : l.goal ? 'ln-goal' : 'ln-step');
  return <section className="bmap-box" aria-label="Whole process">
    <div ref={box}><div className="bmap" style={{ width: map.width, height: map.height }} data-shape={map.shape}>
      <svg width={map.width} height={map.height} aria-hidden="true">
        <defs>{['ln-step', 'ln-goal', 'ln-lit'].map(k => <marker key={k} id={`bm-${k}`} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path className={`bmap-tip ${k}`} d="M0 0L8 4L0 8z" /></marker>)}</defs>
        {[...map.lines].sort((a, b) => Number(a.from === stage) - Number(b.from === stage)).map(l => <path key={`${l.from}>${l.to}`} d={l.path} className={mark(l)} markerEnd={`url(#bm-${mark(l)})`} />)}
      </svg>
      {map.nodes.map(n => <button key={n.state} type="button" className={`bmap-node ${n.tone}${next.has(n.state) ? ' next' : ''}`} aria-pressed={stage === n.state} title={n.state} style={{ left: n.x, top: n.y, width: NODE_W, height: NODE_H }} onClick={() => onStage(n.state)}><strong>{n.state}</strong>{always.has(n.state) && <small>From any stage</small>}</button>)}
    </div></div>
    <p className="bmap-note">Press a stage to change it.{map.hidden > 0 && ` ${map.hidden} more ${map.hidden === 1 ? 'move is' : 'moves are'} not drawn here. Open a stage to see all of its moves.`}</p>
  </section>;
}
