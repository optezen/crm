'use client';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { BlueprintDefinition } from '../../lib/blueprints/types';
import { layoutBlueprint, STAY_H } from '../../lib/builder/blueprintMap';
import { Icon } from '../ui/Icon';

/** Names need this much room. In a narrower space the picture is drawn at this size and shrunk a little. */
const ROOM = 700;

/** The whole blueprint: a box for every stage, a named line for every move. Pressing either opens it in the editor below; nothing is changed here. */
export function BlueprintCanvas({ definition, stage, move, onStage, onMove }: { definition: BlueprintDefinition; stage: string | null; move: string | null; onStage: (state: string) => void; onMove: (from: string, id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(900);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(([e]) => { const w = Math.floor(e!.contentRect.width); if (w) setWidth(w); }); ro.observe(el); return () => ro.disconnect(); }, []);
  const drawn = useDeferredValue(definition), map = useMemo(() => layoutBlueprint(drawn, Math.max(width, ROOM)), [drawn, width]), next = new Set(definition.transitions.filter(t => !t.common && t.from === stage && t.to !== stage).map(t => t.to)), always = new Set(definition.transitions.filter(t => t.common).map(t => t.to));
  /** several moves can share one name tag: pressing it again opens the next one */
  const turn = (ids: string[]) => ids[(ids.indexOf(move ?? '') + 1) % ids.length]!;
  const lit = (l: { from: string; ids: string[] }) => (move ? l.ids.includes(move) : l.from === stage), mark = (l: { from: string; ids: string[]; goal: boolean }) => (lit(l) ? 'ln-lit' : l.goal ? 'ln-goal' : 'ln-step');
  return <section className="bmap-box" aria-label="Whole process">
    <div ref={box}><div className="bmap" style={{ width: map.width, height: map.height, zoom: Math.min(1, width / map.width) }} data-shape={map.shape}>
      <svg width={map.width} height={map.height} aria-hidden="true">
        <defs>{['ln-step', 'ln-goal', 'ln-lit'].map(k => <marker key={k} id={`bm-${k}`} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path className={`bmap-tip ${k}`} d="M0 0L8 4L0 8z" /></marker>)}</defs>
        {[...map.lines].sort((a, b) => Number(lit(a)) - Number(lit(b))).map(l => <path key={l.ids[0]} d={l.path} className={mark(l)} markerEnd={`url(#bm-${mark(l)})`} />)}
      </svg>
      {map.nodes.map(n => <button key={n.state} type="button" className={`bmap-node ${n.tone}${next.has(n.state) ? ' next' : ''}${n.from ? ' bar' : ''}`} aria-pressed={stage === n.state} title={n.state} style={{ left: n.x, top: n.y, width: n.w, height: n.h, ...(n.stays ? { paddingBottom: STAY_H + 2 } : {}) }} onClick={() => onStage(n.state)}><strong>{n.state}</strong>{n.from ? n.from.length > 0 && <small>From {n.from.join(', ')}</small> : always.has(n.state) && <small>From any stage</small>}</button>)}
      {map.nodes.map(n => n.stays && <button key={`stay-${n.state}`} type="button" className={`bmap-stay${lit({ from: n.state, ids: n.stays.ids }) ? ' lit' : ''}`} title={`${n.stays.name}: stays in ${n.state}`} style={{ left: n.x, top: n.y + n.h - STAY_H, width: n.w, height: STAY_H }} onClick={() => onMove(n.state, turn(n.stays!.ids))}><Icon name="loop" size={12} /><span>{n.stays.name}</span></button>)}
      {map.lines.map(l => l.label && <button key={l.ids[0]} type="button" className={`bmap-name${lit(l) ? ' lit' : ''}`} title={`${l.name}: ${l.from} to ${l.to}`} style={{ left: l.label.x, top: l.label.y, maxWidth: l.label.w, height: l.label.h, ...(l.label.h > 20 ? { whiteSpace: 'normal', width: l.label.w } : {}) }} onClick={() => onMove(l.from, turn(l.ids))}>{l.name}</button>)}
    </div></div>
    <p className="bmap-note">Press a stage or the name of a move to change it.{map.hidden > 0 && ` There is no room to draw ${map.hidden} more ${map.hidden === 1 ? 'move' : 'moves'}. Open a stage to see all of its moves.`}</p>
  </section>;
}
