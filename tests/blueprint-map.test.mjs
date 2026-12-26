import test from 'node:test';
import assert from 'node:assert/strict';
import { findGoal, layoutBlueprint } from '../src/lib/builder/blueprintMap.ts';

const move = (from, to, common) => ({ id: `${from}>${to}`, name: `${from} on`, from, to, common });
const tries = n => Array.from({ length: n }, (_, i) => `Try ${i + 1}`);
const calling = (n, later = ['Interested', 'Won', 'Lost']) => ({ states: [...tries(n), 'Connected', ...later], transitions: [...tries(n).slice(1).map((s, i) => move(`Try ${i + 1}`, s)), ...tries(n).map(s => move(s, 'Connected')), ...['Connected', ...later].slice(1).map((s, i) => move(['Connected', ...later][i], s))] });
const real = def => def.transitions.filter(t => !t.common && t.from !== t.to && def.states.includes(t.from) && def.states.includes(t.to));
/** Places along a drawn line. Every number pair in the path is a place on it, or right beside a rounded corner; the big curve is only checked at its ends. */
const places = path => { const pts = [...path.replace(/A[\d.-]+ [\d.-]+ 0 0 1 /g, 'L').matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [+m[1], +m[2]]); if (path.includes('A')) return pts; return pts.slice(1).flatMap(([x, y], i) => { const [a, b] = pts[i]; return Array.from({ length: 21 }, (_, k) => [a + (x - a) * k / 20, b + (y - b) * k / 20]); }); };
const tidy = (def, width) => {
  const m = layoutBlueprint(def, width), say = `${def.states.length} stages at ${width}`; assert.equal(m.nodes.length, def.states.length, say); assert.ok(m.width <= width, say);
  m.nodes.forEach((a, i) => { assert.ok(a.x >= 0 && a.x + a.w <= width && a.y >= 0 && a.y + a.h <= m.height, `${a.state} is inside, ${say}`); for (const b of m.nodes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.state} covers ${b.state}, ${say}`); });
  for (const l of m.lines) for (const [x, y] of places(l.path)) { assert.ok(x >= 0 && x <= width && y >= 0 && y <= m.height, `${l.name} stays inside, ${say}`); for (const n of m.nodes) assert.ok(!(x > n.x + 1 && x < n.x + n.w - 1 && y > n.y + 1 && y < n.y + n.h - 1), `${l.name} runs through ${n.state}, ${say}`); }
  const names = m.lines.flatMap(l => (l.label ? [{ l: l.label.x - l.label.w / 2, r: l.label.x + l.label.w / 2, t: l.label.y - l.label.h / 2, b: l.label.y + l.label.h / 2 }] : [])); names.forEach((a, i) => { for (const b of names.slice(i + 1)) assert.ok(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `two names overlap, ${say}`); for (const n of m.nodes) assert.ok(a.r <= n.x || a.l >= n.x + n.w || a.b <= n.y || a.t >= n.y + n.h, `a name covers ${n.state}, ${say}`); });
  // every move is somewhere: on a line, in the bar of an ending, or counted as not drawn
  const bars = m.nodes.filter(n => n.from), drawn = m.lines.flatMap(l => l.ids), inBar = real(def).filter(t => bars.some(b => b.state === t.to)); assert.equal(drawn.length + inBar.length + m.hidden, real(def).length, `no move is forgotten, ${say}`);
  for (const t of inBar) { const from = bars.find(b => b.state === t.to).from; assert.ok(from.includes(t.from) || from[0] === 'any stage'); } return m;
};

test('tries that share a goal curve around it, and every one points in', () => { const m = tidy(calling(5), 1000); assert.equal(m.shape, 'curve'); assert.equal(m.goal, 'Connected'); assert.equal(m.lines.filter(l => l.goal).length, 5); assert.equal(m.hidden, 0); assert.ok(m.lines.every(l => l.label), 'every move has its name'); });
test('nothing overlaps or leaves the picture, whatever its size and the number of stages', () => { for (const width of [300, 480, 620, 900, 1084]) for (let n = 0; n <= 12; n += n > 7 ? 2 : 1) { tidy(calling(n), width); tidy(calling(n, []), width); } });
test('processes that jump and lead back in any way are still drawn whole', () => {
  let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 30; i++) { const states = [...tries(3 + rnd(12)), ...(rnd(2) ? ['Lost'] : [])], transitions = []; for (let k = 0; k < states.length * 2; k++) { const t = move(states[rnd(states.length)], states[rnd(states.length)]); transitions.push({ ...t, id: `m${k}` }); } for (const width of [640, 1000]) { const m = tidy({ states, transitions }, width); assert.ok(m.hidden <= transitions.length * 0.15, `few moves lack room: ${m.hidden} of ${transitions.length}`); } }
});
test('two moves between the same stages share a line with both names; a lost lead lists where it comes from', () => {
  const m = tidy({ states: ['New', 'Quoted', 'Won', 'Lost'], transitions: [move('New', 'Quoted'), { ...move('New', 'Quoted'), id: 'x', name: 'Again' }, move('Quoted', 'Won'), move('New', 'Lost'), move('Quoted', 'Lost')] }, 900);
  assert.deepEqual(m.lines.find(l => l.to === 'Quoted').ids, ['New>Quoted', 'x']); assert.equal(m.lines.find(l => l.to === 'Quoted').name, 'New on, Again'); assert.deepEqual(m.nodes.find(n => n.state === 'Lost').from, ['New', 'Quoted']);
  assert.deepEqual(layoutBlueprint({ states: ['New', 'Lost'], transitions: [move(undefined, 'Lost', true)] }, 900).nodes.find(n => n.state === 'Lost').from, ['any stage']);
});
test('more than seven stages before the goal, or too little room, become straight rows', () => { assert.equal(layoutBlueprint(calling(6), 1084).shape, 'curve'); assert.equal(layoutBlueprint(calling(8), 1084).shape, 'rows'); assert.equal(layoutBlueprint(calling(5), 320).shape, 'rows'); });
test('a goal needs two earlier stages, and a lost lead is never the goal', () => {
  assert.equal(findGoal({ states: ['New', 'Quoted', 'Won'], transitions: [move('New', 'Quoted'), move('Quoted', 'Won')] }), null);
  assert.equal(findGoal({ states: ['New', 'Quoted', 'Won', 'Lost'], transitions: [move('New', 'Quoted'), move('New', 'Lost'), move('Quoted', 'Lost'), move('Won', 'Lost')] }), null);
});
test('an empty or one-stage blueprint still has a size', () => { for (const states of [[], ['Only']]) { const m = layoutBlueprint({ states, transitions: [] }, 900); assert.ok(m.width > 0 && m.height > 0); assert.equal(m.lines.length, 0); } });
test('a move that keeps the lead in its stage sits under that stage and covers nothing', () => {
  const stay = (s, id) => ({ id, name: `${id} thinking`, from: s, to: s });
  for (const width of [700, 1000]) for (const n of [0, 3, 5]) { const def = calling(n), all = { ...def, transitions: [...def.transitions, ...def.states.map((s, i) => stay(s, `s${i}`)), stay('Connected', 'again')] }, m = tidy(all, width); assert.ok(m.nodes.every(b => b.stays)); assert.deepEqual(m.nodes.find(b => b.state === 'Connected').stays.ids, [`s${n}`, 'again']); }
});
