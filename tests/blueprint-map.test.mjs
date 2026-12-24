import test from 'node:test';
import assert from 'node:assert/strict';
import { findGoal, layoutBlueprint, NODE_H, NODE_W } from '../src/lib/builder/blueprintMap.ts';

const move = (from, to, common) => ({ id: `${from}>${to}`, name: 'x', from, to, common });
const tries = n => Array.from({ length: n }, (_, i) => `Try ${i + 1}`);
const calling = (n, later = ['Interested', 'Won', 'Lost']) => ({ states: [...tries(n), 'Connected', ...later], transitions: [...tries(n).slice(1).map((s, i) => move(`Try ${i + 1}`, s)), ...tries(n).map(s => move(s, 'Connected')), ...['Connected', ...later].slice(1).map((s, i) => move(['Connected', ...later][i], s))] });
const tidy = (m, width) => {
  m.nodes.forEach((a, i) => { assert.ok(a.x >= 0 && a.x + NODE_W <= width && a.y >= 0 && a.y + NODE_H <= m.height, `${a.state} is inside ${width}`); for (const b of m.nodes.slice(i + 1)) assert.ok(a.x + NODE_W <= b.x || b.x + NODE_W <= a.x || a.y + NODE_H <= b.y || b.y + NODE_H <= a.y, `${a.state} covers ${b.state} at ${width}`); });
  assert.ok(m.width <= width); for (const l of m.lines) assert.ok(!/NaN|undefined/.test(l.path));
};

test('tries that share a goal curve around it, and every one points in', () => {
  const m = layoutBlueprint(calling(5), 1000); assert.equal(m.shape, 'curve'); assert.equal(m.goal, 'Connected'); assert.equal(m.lines.filter(l => l.goal).length, 5); assert.equal(m.hidden, 0); assert.equal(m.nodes.length, 9);
});
test('boxes never overlap or leave the picture, whatever its size and the number of stages', () => {
  for (const width of [320, 480, 620, 760, 900, 1084]) for (let n = 0; n <= 12; n++) { tidy(layoutBlueprint(calling(n), width), width); tidy(layoutBlueprint(calling(n, []), width), width); }
});
test('more than seven stages before the goal, or too little room, become straight rows', () => { assert.equal(layoutBlueprint(calling(7), 1084).shape, 'curve'); assert.equal(layoutBlueprint(calling(8), 1084).shape, 'rows'); assert.equal(layoutBlueprint(calling(5), 320).shape, 'rows'); });
test('a goal needs two earlier stages, and a lost lead is never the goal', () => {
  assert.equal(findGoal({ states: ['New', 'Quoted', 'Won'], transitions: [move('New', 'Quoted'), move('Quoted', 'Won')] }), null);
  assert.equal(findGoal({ states: ['New', 'Quoted', 'Won', 'Lost'], transitions: [move('New', 'Quoted'), move('New', 'Lost'), move('Quoted', 'Lost'), move('Won', 'Lost')] }), null);
});
test('moves that are not drawn are counted; broken ones and moves from any stage are not', () => {
  const m = layoutBlueprint({ states: ['New', 'Talking', 'Quoted', 'Won'], transitions: [move('New', 'Talking'), move('Talking', 'Quoted'), move('Quoted', 'Won'), move('Quoted', 'New'), move(undefined, 'Won', true), move('New', 'Nowhere'), move('Won', 'Won')] }, 900);
  assert.equal(m.shape, 'rows'); assert.equal(m.lines.length, 3); assert.equal(m.hidden, 1);
});
test('an empty or one-stage blueprint still has a size', () => { for (const states of [[], ['Only']]) { const m = layoutBlueprint({ states, transitions: [] }, 900); assert.ok(m.width > 0 && m.height > 0); assert.equal(m.lines.length, 0); } });
