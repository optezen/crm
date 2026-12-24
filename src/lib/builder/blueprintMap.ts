// Where every box and line goes in the blueprint picture. Pure, so it can be tested without a browser.
// When several stages lead to one goal, they curve around it and each points in; what comes after the goal sits in a row below.
// With no shared goal, or no room for the curve, the stages run in straight rows that wrap. The picture never needs sideways scrolling.
import type { BlueprintDefinition } from '../blueprints/types.ts';

export const NODE_W = 144, NODE_H = 48, GAP = 38, ROW = 88, PAD = 10;
export type MapNode = { state: string; x: number; y: number; tone: 'stage' | 'goal' | 'out' };
export type MapLine = { from: string; to: string; path: string; goal: boolean };
export type BlueprintMap = { shape: 'curve' | 'rows'; goal: string | null; width: number; height: number; nodes: MapNode[]; lines: MapLine[]; /** moves that are real but not drawn, so the page can say so */ hidden: number };
type Def = Pick<BlueprintDefinition, 'states' | 'transitions'>;
type Point = { x: number; y: number };

/** An ending nobody aims for. It is never picked as the goal in the middle. */
const isOut = (s: string) => /\b(lost|dead|junk|spam|cancell?ed|rejected|declined|closed lost|no longer|not interested|unqualified|disqualified|dropped)\b/i.test(s);
const realMoves = (def: Def) => def.transitions.filter(t => !t.common && t.from !== undefined && t.from !== t.to && def.states.includes(t.from) && def.states.includes(t.to));

/** The stage that most earlier stages lead to. One earlier stage is just the next step, so a goal needs at least two. */
export function findGoal(def: Def): string | null {
  let best: string | null = null, most = 1;
  def.states.forEach((s, i) => { if (isOut(s)) return; const n = new Set(realMoves(def).filter(t => t.to === s && def.states.indexOf(t.from!) < i).map(t => t.from)).size; if (n > most) { best = s; most = n; } });
  return best;
}

const inside = (p: Point, c: Point, pad: number) => Math.abs(p.x - c.x) < NODE_W / 2 + pad && Math.abs(p.y - c.y) < NODE_H / 2 + pad;
const clash = (a: Point, b: Point) => Math.abs(a.x - b.x) < NODE_W + 12 && Math.abs(a.y - b.y) < NODE_H + 12;
const n1 = (n: number) => Math.round(n * 10) / 10;

export function layoutBlueprint(def: Def, width: number): BlueprintMap {
  const moves = realMoves(def), has = (a: string, b: string) => moves.some(t => t.from === a && t.to === b);
  const nodes: MapNode[] = [], lines: MapLine[] = [], goal = findGoal(def), W = Math.max(width, NODE_W + PAD * 2);
  const put = (state: string, c: Point) => nodes.push({ state, x: n1(c.x - NODE_W / 2), y: n1(c.y - NODE_H / 2), tone: isOut(state) ? 'out' : state === goal || (!moves.some(t => t.from === state) && moves.some(t => t.to === state)) ? 'goal' : 'stage' });

  /** Straight rows from `top` (the middle of the first row), joined where a move to the next stage exists. */
  const rows = (states: string[], top: number) => {
    const per = Math.max(1, Math.floor((W - PAD * 2 + GAP) / (NODE_W + GAP))), wide = Math.min(per, states.length), x0 = (W - wide * NODE_W - (wide - 1) * GAP) / 2 + NODE_W / 2;
    const at = states.map((_, i): Point => ({ x: x0 + (i % per) * (NODE_W + GAP), y: top + Math.floor(i / per) * ROW }));
    states.forEach((s, i) => { put(s, at[i]!); const a = at[i]!, b = at[i + 1], next = states[i + 1]; if (!b || !next || !has(s, next)) return;
      lines.push({ from: s, to: next, goal: false, path: a.y === b.y ? `M${n1(a.x + NODE_W / 2 + 3)} ${a.y}H${n1(b.x - NODE_W / 2 - 4)}` : `M${n1(a.x)} ${a.y + NODE_H / 2 + 3}V${a.y + ROW / 2}H${n1(b.x)}V${b.y - NODE_H / 2 - 4}` }); });
    return at;
  };
  const done = (shape: BlueprintMap['shape'], bottom: number): BlueprintMap => ({ shape, goal, width: W, height: bottom + NODE_H / 2 + PAD, nodes, lines, hidden: moves.filter(t => !lines.some(l => l.from === t.from && l.to === t.to)).length });

  const before = goal ? def.states.slice(0, def.states.indexOf(goal)) : [], n = before.length;
  if (goal && n <= 7) {
    const rx = Math.min(W / 2 - NODE_W / 2 - PAD, 190 + n * 34), ry = n < 4 ? 116 : 104 + n * 6, first = n === 2 ? 145 : 180, step = (first * 2 - 180) / (n - 1);
    const mid: Point = { x: W / 2, y: PAD + NODE_H / 2 + ry * (n === 2 ? Math.sin(Math.PI * 35 / 180) : 1) }, angle = (i: number) => (first - i * step) * Math.PI / 180;
    const on = (r: number): Point => ({ x: mid.x + rx * Math.cos(r), y: mid.y - ry * Math.sin(r) }), ring = before.map((_, i) => on(angle(i)));
    if (![...ring, mid].some((a, i, all) => all.slice(i + 1).some(b => clash(a, b)))) {
      before.forEach((s, i) => { put(s, ring[i]!); const next = before[i + 1];
        if (next && has(s, next)) { // follow the curve from the edge of this box to the edge of the next
          const a = angle(i), b = angle(i + 1), pts = Array.from({ length: 121 }, (_, k) => on(a + (b - a) * k / 120)), out = pts.find(p => !inside(p, ring[i]!, 3)), stop = pts.findLast(p => !inside(p, ring[i + 1]!, 5));
          if (out && stop) lines.push({ from: s, to: next, goal: false, path: `M${n1(out.x)} ${n1(out.y)}A${n1(rx)} ${ry} 0 0 1 ${n1(stop.x)} ${n1(stop.y)}` });
        }
        if (has(s, goal)) { const p = ring[i]!, pts = Array.from({ length: 121 }, (_, k): Point => ({ x: p.x + (mid.x - p.x) * k / 120, y: p.y + (mid.y - p.y) * k / 120 })), out = pts.find(q => !inside(q, p, 3))!, stop = pts.findLast(q => !inside(q, mid, 5))!;
          lines.push({ from: s, to: goal, goal: true, path: `M${n1(out.x)} ${n1(out.y)}L${n1(stop.x)} ${n1(stop.y)}` }); } });
      put(goal, mid);
      const later = def.states.slice(n + 1); if (!later.length) return done('curve', mid.y);
      const at = rows(later, mid.y + ROW), to = at[0]!; if (has(goal, later[0]!)) lines.push({ from: goal, to: later[0]!, goal: false, path: `M${n1(mid.x)} ${n1(mid.y + NODE_H / 2 + 3)}V${n1(mid.y + ROW / 2)}H${n1(to.x)}V${n1(to.y - NODE_H / 2 - 4)}` });
      return done('curve', at.at(-1)!.y);
    }
  }
  const at = rows(def.states, PAD + NODE_H / 2); return done('rows', at.at(-1)?.y ?? PAD + NODE_H / 2);
}
