// Where every box, line and label goes on the blueprint map. Pure, so it can be tested without a browser.
// Stages run top to bottom. A move to the very next stage is a straight line; a jump ahead runs down the right side and a move back runs up the left, each in its own lane.
import type { BlueprintDefinition } from '../blueprints/types.ts';

export const NODE_W = 190, NODE_H = 52, ROW = 116, LANE = 138, LABEL_W = 126, PAD = 14;
export type MapEdge = { id: string; path: string; x: number; y: number; kind: 'next' | 'ahead' | 'back' };
export type BlueprintMap = { width: number; height: number; nodes: { state: string; x: number; y: number }[]; edges: MapEdge[] };

export function layoutBlueprint(def: Pick<BlueprintDefinition, 'states' | 'transitions'>): BlueprintMap {
  const at = new Map(def.states.map((s, i) => [s, i])); const straight = new Set<number>();
  const lanes: { ahead: [number, number][][]; back: [number, number][][] } = { ahead: [], back: [] };
  const placed = def.transitions.filter(t => !t.common && t.from !== undefined && at.has(t.from) && at.has(t.to) && t.from !== t.to)
    .map(t => ({ id: t.id, a: at.get(t.from!)!, b: at.get(t.to)! }))
    .sort((x, y) => Math.abs(x.b - x.a) - Math.abs(y.b - y.a) || x.a - y.a)
    .map(e => {
      if (e.b === e.a + 1 && !straight.has(e.a)) { straight.add(e.a); return { ...e, kind: 'next' as const, lane: 0 }; }
      const kind = e.b > e.a ? 'ahead' as const : 'back' as const, lo = Math.min(e.a, e.b), hi = Math.max(e.a, e.b), side = lanes[kind];
      let lane = side.findIndex(l => l.every(([p, q]) => hi <= p || lo >= q)); if (lane < 0) { lane = side.length; side.push([]); } side[lane]!.push([lo, hi]);
      return { ...e, kind, lane };
    });
  const left = PAD + lanes.back.length * LANE, right = left + NODE_W, mid = left + NODE_W / 2;
  const top = (i: number) => PAD + i * ROW, middle = (i: number) => top(i) + NODE_H / 2;
  const edges = placed.map((e): MapEdge => {
    if (e.kind === 'next') { const y1 = top(e.a) + NODE_H, y2 = top(e.b); return { id: e.id, kind: e.kind, path: `M${mid} ${y1}V${y2 - 3}`, x: mid, y: (y1 + y2) / 2 }; }
    const out = e.kind === 'ahead' ? 1 : -1, edge = out > 0 ? right : left, x = edge + out * (e.lane * LANE + LANE / 2 + 4), y1 = middle(e.a) + 9, y2 = middle(e.b) - 9, down = y2 > y1 ? 1 : -1, r = 10;
    // the label sits in the gap between two rows, never level with a box
    const lo = Math.min(e.a, e.b), gap = lo + Math.floor((Math.abs(e.b - e.a) - 1) / 2);
    return { id: e.id, kind: e.kind, x, y: top(gap) + NODE_H + (ROW - NODE_H) / 2, path: `M${edge} ${y1}H${x - out * r}Q${x} ${y1} ${x} ${y1 + down * r}V${y2 - down * r}Q${x} ${y2} ${x - out * r} ${y2}H${edge + out * 3}` };
  });
  return { width: right + lanes.ahead.length * LANE + PAD, height: top(Math.max(0, def.states.length - 1)) + NODE_H + PAD, nodes: def.states.map((state, i) => ({ state, x: left, y: top(i) })), edges };
}
