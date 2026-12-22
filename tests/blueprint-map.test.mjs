import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutBlueprint, NODE_H, NODE_W, LABEL_W } from '../src/lib/builder/blueprintMap.ts';

const move = (id, from, to, common) => ({ id, name: id, from, to, common });
const def = { states: ['New', 'Talking', 'Quoted', 'Won', 'Lost'], transitions: [
  move('a', 'New', 'Talking'), move('b', 'Talking', 'Quoted'), move('c', 'Quoted', 'Won'), move('skip', 'New', 'Quoted'), move('far', 'New', 'Lost'), move('far2', 'Talking', 'Lost'), move('back', 'Quoted', 'New'), move('twin', 'New', 'Talking'),
  move('any', undefined, 'Lost', true), move('gone', 'New', 'Nowhere'), move('self', 'Won', 'Won')] };

test('every real move is drawn once; moves from any stage and broken ones are not lines', () => {
  assert.deepEqual(layoutBlueprint(def).edges.map(e => e.id).sort(), ['a', 'b', 'back', 'c', 'far', 'far2', 'skip', 'twin']);
  assert.deepEqual(Object.fromEntries(layoutBlueprint(def).edges.map(e => [e.id, e.kind])), { a: 'next', b: 'next', c: 'next', twin: 'ahead', skip: 'ahead', far: 'ahead', far2: 'ahead', back: 'back' });
});
test('labels never cover a box, another label, or fall outside the map', () => {
  const m = layoutBlueprint(def), H = 30; const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const labels = m.edges.map(e => ({ id: e.id, l: e.x - LABEL_W / 2, r: e.x + LABEL_W / 2, t: e.y - H / 2, b: e.y + H / 2 })), boxes = m.nodes.map(n => ({ id: n.state, l: n.x, r: n.x + NODE_W, t: n.y, b: n.y + NODE_H }));
  labels.forEach((a, i) => { assert.ok(a.l >= 0 && a.r <= m.width && a.t >= 0 && a.b <= m.height, `${a.id} is inside`); for (const b of [...labels.slice(i + 1), ...boxes]) assert.ok(!hit(a, b), `${a.id} covers ${b.id}`); });
});
test('an empty or one-stage blueprint still has a size', () => { for (const states of [[], ['Only']]) { const m = layoutBlueprint({ states, transitions: [] }); assert.ok(m.width > 0 && m.height > 0); assert.equal(m.edges.length, 0); } });
