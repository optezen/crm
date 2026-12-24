// Where every box, line and name goes in the blueprint picture. Pure, so it can be tested without a browser.
// Stages that lead to one goal curve around it. After the goal (or from the first stage, when there is no goal) the main path runs left to right, with the other stages under it.
// Every move is drawn. A move that keeps the lead where it is sits in a strip under its stage. Lines find their own way around the boxes and never share a track. Leads that end (Lost) sit in a bar that says where they come from, because a line from every stage would hide the rest.
import type { BlueprintDefinition } from '../blueprints/types.ts';

export const NODE_W = 150, NODE_H = 48, PAD = 12;
const CELL = 10, SIDE = 60, LINE = 16;
/** The strip under a stage for the moves that keep a lead in it. */
export const STAY_H = 24;
export type MapNode = { state: string; x: number; y: number; w: number; h: number; tone: 'stage' | 'goal' | 'out'; /** for a bar at the bottom: the stages that lead to it */ from?: string[]; /** moves that start and end here */ stays?: { ids: string[]; name: string } };
export type MapLine = { from: string; to: string; ids: string[]; name: string; path: string; goal: boolean; label?: { x: number; y: number; w: number; h: number } };
export type BlueprintMap = { shape: 'curve' | 'rows'; goal: string | null; width: number; height: number; nodes: MapNode[]; lines: MapLine[]; /** moves with no room for a line, so the page can say so */ hidden: number };
type Def = Pick<BlueprintDefinition, 'states' | 'transitions'>;
type Point = { x: number; y: number };
type Pair = { from: string; to: string; ids: string[]; name: string };

/** An ending nobody aims for. It is never the goal and never on the main path. */
const isOut = (s: string) => /\b(lost|dead|junk|spam|cancell?ed|rejected|declined|no longer|not interested|unqualified|disqualified|dropped)\b/i.test(s);
const realMoves = (def: Def) => def.transitions.filter(t => !t.common && t.from !== undefined && t.from !== t.to && def.states.includes(t.from) && def.states.includes(t.to));

/** The stage that most earlier stages lead to. One earlier stage is just the next step, so a goal needs at least two. */
export function findGoal(def: Def): string | null {
  let best: string | null = null, most = 1;
  def.states.forEach((s, i) => { if (isOut(s)) return; const n = new Set(realMoves(def).filter(t => t.to === s && def.states.indexOf(t.from!) < i).map(t => t.from)).size; if (n > most) { best = s; most = n; } });
  return best;
}

const n1 = (n: number) => Math.round(n * 10) / 10;
const textWidth = (s: string) => Math.ceil(s.length * 6.5) + 16;
/** The sizes a name can take: one line, or two when that is narrower. */
const sizes = (s: string) => { const one = { w: Math.min(textWidth(s), 190), h: LINE + 4 }, words = s.split(' '); const two = Math.min(...words.slice(1).map((_, i) => Math.max(textWidth(words.slice(0, i + 1).join(' ')), textWidth(words.slice(i + 1).join(' ')))), Infinity); return two < one.w ? [one, { w: two, h: LINE * 2 + 2 }] : [one]; };
const mid = (n: MapNode): Point => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
const within = (p: Point, n: MapNode, pad: number) => p.x > n.x - pad && p.x < n.x + n.w + pad && p.y > n.y - pad && p.y < n.y + n.h + pad;

/** Finds tracks for lines on a grid: around boxes, few bends, crossing others only at a right angle. */
class Tracks {
  private cols: number; private rows: number; private solid: Uint8Array; private flat: Uint8Array; private up: Uint8Array; private nodes: MapNode[];
  constructor(width: number, height: number, nodes: MapNode[]) {
    this.cols = Math.floor(width / CELL); this.rows = Math.floor(height / CELL); this.nodes = nodes; const n = this.cols * this.rows;
    this.solid = new Uint8Array(n); this.flat = new Uint8Array(n); this.up = new Uint8Array(n);
    for (const b of nodes) for (let y = Math.max(0, Math.floor((b.y - 8) / CELL)); y <= Math.min(this.rows - 1, Math.ceil((b.y + b.h + 8) / CELL)); y++) for (let x = Math.max(0, Math.floor((b.x - 8) / CELL)); x <= Math.min(this.cols - 1, Math.ceil((b.x + b.w + 8) / CELL)); x++) if (within({ x: x * CELL, y: y * CELL }, b, 8)) this.solid[y * this.cols + x] = 1;
  }
  /** A line that is already drawn, such as the curve: it may be crossed, not followed. */
  mark(points: Point[]) { for (const p of points) { const i = Math.round(p.y / CELL) * this.cols + Math.round(p.x / CELL); if (i >= 0 && i < this.flat.length) { this.flat[i] = 2; this.up[i] = 2; } } }
  /** The free places just outside a box, with the way out of it (0 right, 1 down, 2 left, 3 up). */
  private doors(b: MapNode) {
    const out: { i: number; d: number; edge: Point }[] = [], add = (x: number, y: number, d: number, edge: Point) => { if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return; const i = y * this.cols + x; if (!this.solid[i] && !(d % 2 ? this.up[i] : this.flat[i])) out.push({ i, d, edge }); };
    for (let x = Math.ceil((b.x + 14) / CELL); x * CELL <= b.x + b.w - 14; x++) { add(x, Math.ceil((b.y + b.h + 8) / CELL), 1, { x: x * CELL, y: b.y + b.h }); add(x, Math.floor((b.y - 8) / CELL), 3, { x: x * CELL, y: b.y }); }
    for (let y = Math.ceil((b.y + 9) / CELL); y * CELL <= b.y + b.h - 9; y++) { add(Math.ceil((b.x + b.w + 8) / CELL), y, 0, { x: b.x + b.w, y: y * CELL }); add(Math.floor((b.x - 8) / CELL), y, 2, { x: b.x, y: y * CELL }); }
    return out;
  }
  find(a: MapNode, b: MapNode): Point[] | null {
    const n = this.cols * this.rows, cost = new Float64Array(n * 4).fill(Infinity), back = new Int32Array(n * 4).fill(-1), step = [1, this.cols, -1, -this.cols];
    const starts = new Map<number, Point>(), ends = new Map<number, Point>(), heap: [number, number][] = [];
    const push = (c: number, s: number) => { let i = heap.push([c, s]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
    const pop = () => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l; if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; } } return top; };
    // leaving or arriving near the middle of a side looks calmer than at a corner
    const off = (p: Point, box: MapNode) => { const c = mid(box); return (p.y === box.y || p.y === box.y + box.h ? Math.abs(p.x - c.x) : Math.abs(p.y - c.y)) / 40; };
    for (const o of this.doors(a)) { const s = o.i * 4 + o.d, c = off(o.edge, a); if (c < cost[s]!) { cost[s] = c; starts.set(s, o.edge); push(c, s); } }
    for (const o of this.doors(b)) ends.set(o.i * 4 + (o.d + 2) % 4, o.edge);
    let done = -1;
    while (heap.length) {
      const [c, s] = pop(); if (s < 0) { done = -s - 1; break; } if (c > cost[s]!) continue; const i = s >> 2, d = s & 3, end = ends.get(s);
      if (end) push(c + off(end, b), -s - 1); // compared with the other ways in before it is chosen
      for (const t of [d, (d + 1) % 4, (d + 3) % 4]) {
        if (t !== d && (this.flat[i] || this.up[i])) continue; // no turning on another line
        const x = i % this.cols; if ((t === 0 && x === this.cols - 1) || (t === 2 && x === 0)) continue; const j = i + step[t]!; if (j < 0 || j >= n || this.solid[j]) continue;
        const along = t % 2 ? this.up[j]! : this.flat[j]!, across = t % 2 ? this.flat[j]! : this.up[j]!; if (along === 1) continue;
        const beside = t % 2 ? (this.up[j - 1] || this.up[j + 1]) : (this.flat[j - this.cols] || this.flat[j + this.cols]);
        const k = c + 1 + (t === d ? 0 : 5) + (across || along ? 9 : 0) + (beside ? 3.5 : 0), q = j * 4 + t; if (k < cost[q]!) { cost[q] = k; back[q] = s; push(k, q); }
      }
    }
    if (done < 0) return null;
    const cells: number[] = []; for (let s = done; s >= 0; s = back[s]!) cells.push(s); cells.reverse();
    cells.forEach((s, k) => { const i = s >> 2, next = cells[k + 1]; for (const d of [s & 3, next === undefined ? s & 3 : next & 3]) (d % 2 ? this.up : this.flat)[i] = 1; });
    const pts: Point[] = [starts.get(cells[0]!)!]; cells.forEach((s, k) => { const next = cells[k + 1]; if (next !== undefined && (next & 3) !== (s & 3)) pts.push({ x: ((s >> 2) % this.cols) * CELL, y: Math.floor((s >> 2) / this.cols) * CELL }); }); pts.push(ends.get(done)!);
    return pts;
  }
}

const curveLine = (pts: Point[]) => { // the last piece stops short, so the arrow touches the box
  const p = pts.map(q => ({ ...q })), z = p.at(-1)!, y = p.at(-2)!; z.x -= Math.sign(z.x - y.x) * 2; z.y -= Math.sign(z.y - y.y) * 2; let d = `M${p[0]!.x} ${p[0]!.y}`;
  for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1]!, b = p[i]!, c = p[i + 1]!, r = Math.min(7, (Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 2, (Math.abs(c.x - b.x) + Math.abs(c.y - b.y)) / 2); d += `L${b.x - Math.sign(b.x - a.x) * r} ${b.y - Math.sign(b.y - a.y) * r}Q${b.x} ${b.y} ${b.x + Math.sign(c.x - b.x) * r} ${b.y + Math.sign(c.y - b.y) * r}`; }
  return `${d}L${z.x} ${z.y}`;
};
const dots = (pts: Point[]) => pts.slice(1).flatMap((b, i) => { const a = pts[i]!, n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 6)); return Array.from({ length: n }, (_, k): Point => ({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n })); });

const unnamed = (m: BlueprintMap) => m.lines.filter(l => !l.label).length + m.hidden;
export function layoutBlueprint(def: Def, width: number): BlueprintMap {
  // tried in turn until every move has its line and its name: the curve, then rows, each with more and more room between the rows
  let best: BlueprintMap | null = null;
  for (const [bend, row] of [[true, 142], [true, 176], [true, 210], [false, 142], [false, 176], [false, 220]] as const) { const m = draw(def, width, bend, row); if (bend && m.shape === 'rows') continue; if (!best || unnamed(m) < unnamed(best)) best = m; if (!unnamed(best)) break; }
  return best!;
}

function draw(def: Def, width: number, bend: boolean, ROW: number): BlueprintMap {
  const moves = realMoves(def), goal = findGoal(def), W = Math.max(width, NODE_W + SIDE * 2), nodes: MapNode[] = [];
  const has = (a: string, b: string) => moves.some(t => t.from === a && t.to === b);
  const staying = (s: string) => { const own = def.transitions.filter(t => !t.common && t.from === s && t.to === s); return own.length ? { stays: { ids: own.map(t => t.id), name: own.map(t => t.name).join(', ') } } : {}; }, tall = (s: string) => ('stays' in staying(s) ? STAY_H : 0);
  const put = (state: string, x: number, y: number) => nodes.push({ state, ...staying(state), x: n1(x - NODE_W / 2), y: n1(y - NODE_H / 2), w: NODE_W, h: NODE_H + tall(state), tone: isOut(state) ? 'out' : state === goal || (!moves.some(t => t.from === state) && moves.some(t => t.to === state)) ? 'goal' : 'stage' });
  // several moves between the same two stages share a line that carries all their names
  const pairs: Pair[] = []; for (const t of moves) { const p = pairs.find(q => q.from === t.from && q.to === t.to); if (p) { p.ids.push(t.id); p.name += `, ${t.name}`; } else pairs.push({ from: t.from!, to: t.to, ids: [t.id], name: t.name }); }

  // ----- the curve -----
  let ring = goal ? def.states.slice(0, def.states.indexOf(goal)).filter(s => !isOut(s)) : []; const n = ring.length;
  const rx = Math.min(W / 2 - NODE_W / 2 - 30, 190 + n * 40), ry = (n < 4 ? 126 : 112 + n * 7) + (ROW - 142) * 1.5, first = n === 2 ? 145 : 180, stepA = (first * 2 - 180) / (n - 1), top = PAD + 20 + NODE_H / 2;
  const centre: Point = { x: W / 2, y: top + ry * (n === 2 ? Math.sin(Math.PI * 35 / 180) : 1) }, angle = (i: number) => (first - i * stepA) * Math.PI / 180, on = (r: number): Point => ({ x: centre.x + rx * Math.cos(r), y: centre.y - ry * Math.sin(r) });
  const spots = [...ring.map((_, i) => on(angle(i))), centre], clash = spots.some((a, i) => spots.slice(i + 1).some(b => Math.abs(a.x - b.x) < NODE_W + 16 && Math.abs(a.y - b.y) < NODE_H + 14 + (def.states.some(tall) ? STAY_H : 0)));
  const curve = bend && !!goal && n >= 2 && n <= 7 && !clash; if (!curve) ring = [];
  if (curve) { ring.forEach((s, i) => put(s, spots[i]!.x, spots[i]!.y)); put(goal!, centre.x, centre.y); }

  // ----- the main path, then the other stages under it -----
  const placed = new Set([...ring, ...(curve ? [goal!] : [])]), free = def.states.filter(s => !placed.has(s) && !isOut(s)), path: string[] = [];
  for (let at: string | undefined = curve ? goal! : free[0]; at;) { if (!placed.has(at)) { path.push(at); placed.add(at); } const from: string = at; at = moves.find(t => t.from === from && !placed.has(t.to) && !isOut(t.to))?.to; }
  const room = W - SIDE * 2, fit = Math.max(1, Math.min(4, Math.floor((room + 110) / (NODE_W + 110)))), cols = Math.min(fit, Math.max(path.length, Math.min(fit, 3))), gap = cols > 1 ? Math.min(190, (room - cols * NODE_W) / (cols - 1)) : 0;
  const x0 = (W - cols * NODE_W - (cols - 1) * gap) / 2 + NODE_W / 2, colX = (c: number) => x0 + c * (NODE_W + gap);
  let y = curve ? centre.y + ROW : top; const colOf = new Map<string, number>();
  path.forEach((s, i) => { if (i && i % cols === 0) y += ROW; colOf.set(s, i % cols); put(s, colX(i % cols), y); });
  const others = free.filter(s => !placed.has(s)); if (path.length && others.length) y += ROW;
  let taken = new Set<number>(); for (const s of others) {
    if (taken.size === cols) { taken = new Set(); y += ROW; }
    const near = moves.flatMap(t => (t.from === s ? [t.to] : t.to === s ? [t.from!] : [])).map(o => colOf.get(o)).find(c => c !== undefined) ?? 0, col = Array.from({ length: cols }, (_, c) => c).filter(c => !taken.has(c)).sort((a, b) => Math.abs(a - near) - Math.abs(b - near) || b - a)[0]!;
    taken.add(col); colOf.set(s, col); put(s, colX(col), y);
  }
  // ----- endings nobody aims for -----
  let bottom = nodes.length ? Math.max(...nodes.map(b => b.y + b.h)) : 0; const outs = def.states.filter(isOut); if (outs.length) bottom += 62;
  for (const s of outs) { const from = def.transitions.some(t => t.common && t.to === s) ? ['any stage'] : [...new Set(moves.filter(t => t.to === s).map(t => t.from!))], w = W - SIDE * 2, h = 34 + (from.length ? Math.ceil((from.join(', ').length + 6) * 6.6 / (w - 32)) * 18 : 0) + tall(s); nodes.push({ state: s, ...staying(s), x: SIDE, y: bottom, w, h, tone: 'out', from }); bottom += h + 12; }
  const height = Math.max(bottom, 0) + (outs.length ? 0 : 34) + PAD, box = new Map(nodes.map(b => [b.state, b]));

  // ----- lines -----
  const tracks = new Tracks(W, height, nodes), lines: MapLine[] = [], runs: Point[][] = []; let hidden = 0; const rest: Pair[] = [];
  const free1 = (pts: Point[], a: MapNode, b: MapNode) => { const from = pts.findIndex(p => !within(p, a, 3)), to = pts.findLastIndex(p => !within(p, b, 5)); return pts.slice(from, to + 1); };
  for (const p of pairs) {
    const a = box.get(p.from)!, b = box.get(p.to)!, i = ring.indexOf(p.from), base = { ...p, goal: p.to === goal && i >= 0 };
    if (isOut(p.to)) continue;
    if (i >= 0 && ring[i + 1] === p.to) { const s = angle(i), e = angle(i + 1), pts = free1(Array.from({ length: 121 }, (_, k) => on(s + (e - s) * k / 120)), a, b), f = pts[0]!, l = pts.at(-1)!; lines.push({ ...base, path: `M${n1(f.x)} ${n1(f.y)}A${n1(rx)} ${ry} 0 0 1 ${n1(l.x)} ${n1(l.y)}` }); runs.push(pts); tracks.mark(pts); }
    else if (base.goal) { const s = mid(a), e = mid(b), pts = free1(Array.from({ length: 121 }, (_, k): Point => ({ x: s.x + (e.x - s.x) * k / 120, y: s.y + (e.y - s.y) * k / 120 })), a, b), f = pts[0]!, l = pts.at(-1)!; lines.push({ ...base, path: `M${n1(f.x)} ${n1(f.y)}L${n1(l.x)} ${n1(l.y)}` }); runs.push(pts); tracks.mark(pts); }
    else rest.push(p);
  }
  const curved = lines.length;
  // the main path gets the straightest tracks, then short lines before long ones
  const main = (p: Pair) => { const i = path.indexOf(p.to); return i >= 0 && (i ? path[i - 1] === p.from : p.from === goal); }, far = (p: Pair) => { const a = mid(box.get(p.from)!), b = mid(box.get(p.to)!); return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };
  for (const p of rest.sort((a, b) => Number(main(b)) - Number(main(a)) || far(a) - far(b))) { const pts = tracks.find(box.get(p.from)!, box.get(p.to)!); if (!pts) { hidden += p.ids.length; continue; } lines.push({ ...p, goal: false, path: curveLine(pts) }); runs.push(dots(pts)); }

  // ----- names: on their own line, never on a box or another name, and on another line only when nothing else is free -----
  const labels: { l: number; r: number; t: number; b: number }[] = [];
  lines.map((l, i) => ({ l, i })).sort((a, b) => Number(a.i >= curved) - Number(b.i >= curved) || runs[a.i]!.length - runs[b.i]!.length).forEach(({ l, i }) => {
    const run = runs[i]!; let best: { p: Point; w: number; h: number } | null = null, low = Infinity;
    sizes(l.name).forEach(({ w, h }, two) => run.forEach((p, k) => {
      const r = { l: p.x - w / 2, r: p.x + w / 2, t: p.y - h / 2, b: p.y + h / 2 }, hit = (o: typeof r, g: number) => r.l < o.r + g && r.r > o.l - g && r.t < o.b + g && r.b > o.t - g;
      if (r.l < 0 || r.r > W || r.t < 0 || r.b > height || nodes.some(b => hit({ l: b.x, r: b.x + b.w, t: b.y, b: b.y + b.h }, 3)) || labels.some(o => hit(o, 2))) return;
      const crossed = runs.reduce((c, other, j) => c + (j !== i && other.some(q => q.x > r.l - 2 && q.x < r.r + 2 && q.y > r.t - 1 && q.y < r.b + 1) ? 1 : 0), 0), own = run.filter(q => q.x > r.l && q.x < r.r && q.y > r.t && q.y < r.b);
      const bent = i >= curved && own.some(q => Math.abs(q.x - p.x) > 3) && own.some(q => Math.abs(q.y - p.y) > 3), score = crossed * 100 + (bent ? 40 : 0) + two * 30 + Math.abs(k - run.length / 2) / run.length * 10;
      if (score < low) { low = score; best = { p, w, h }; }
    }));
    if (best) { const { p, w, h } = best as { p: Point; w: number; h: number }; l.label = { x: n1(p.x), y: n1(p.y), w, h }; labels.push({ l: p.x - w / 2, r: p.x + w / 2, t: p.y - h / 2, b: p.y + h / 2 }); }
  });
  return { shape: curve ? 'curve' : 'rows', goal, width: W, height, nodes, lines, hidden };
}
