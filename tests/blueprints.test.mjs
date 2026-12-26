import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LEAD_BLUEPRINT } from '../src/lib/blueprints/types.ts';
import { availableTransitions, simulateTransition, summarizeBlueprint, validateBlueprint } from '../src/lib/blueprints/validate.ts';

test('blueprint validator accepts default lead blueprint and rejects invalid ones', () => {
  assert.equal(validateBlueprint(DEFAULT_LEAD_BLUEPRINT).ok, true);
  assert.equal(validateBlueprint({ states: ['OnlyOne'], transitions: [] }).ok, false);
  assert.equal(
    validateBlueprint({
      states: ['A', 'B'],
      transitions: [{ id: 'bad', name: 'Nowhere', from: 'A', to: 'C' }],
    }).ok,
    false,
  );
});

test('a move can keep the lead in the same stage, but "from any stage" never offers the stage it is already in', () => {
  const def = { states: ['A', 'B'], transitions: [{ id: 'stay', name: 'Still thinking', from: 'A', to: 'A' }, { id: 'any', name: 'To A', common: true, to: 'A' }] };
  assert.equal(validateBlueprint(def).ok, true);
  assert.deepEqual(availableTransitions(def, 'A', 'employee', true).map(t => t.id), ['stay']);
  assert.deepEqual(availableTransitions(def, 'B', 'employee', true).map(t => t.id), ['any']);
  const r = simulateTransition(def, { currentState: 'A', transitionId: 'stay', role: 'employee', isOwner: true, fields: {} }); assert.equal(r.ok, true); assert.equal(r.nextState, 'A');
});

test('availableTransitions respects state, role, owner, and common transitions', () => {
  const empNew = availableTransitions(DEFAULT_LEAD_BLUEPRINT, 'New', 'employee', true);
  assert.deepEqual(empNew.map((t) => t.id), ['qualify', 'mark_lost']);

  const empProposal = availableTransitions(DEFAULT_LEAD_BLUEPRINT, 'Proposal', 'employee', true);
  assert.deepEqual(empProposal.map((t) => t.id), ['mark_lost']); // close_won is manager/admin/owner only

  const mgrProposal = availableTransitions(DEFAULT_LEAD_BLUEPRINT, 'Proposal', 'manager', false);
  assert.deepEqual(mgrProposal.map((t) => t.id), ['close_won', 'mark_lost']);

  const pipelineConstrained = availableTransitions(DEFAULT_LEAD_BLUEPRINT, 'New', 'employee', true, ['New', 'Lost']);
  assert.deepEqual(pipelineConstrained.map((t) => t.id), ['mark_lost']);
});

test('simulateTransition enforces During requirements and reports After actions', () => {
  const blocked = simulateTransition(DEFAULT_LEAD_BLUEPRINT, {
    currentState: 'New',
    transitionId: 'qualify',
    role: 'employee',
    isOwner: true,
    fields: {},
    note: '',
    checkedItems: [],
  });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.reasons.some((r) => r.includes('summary')));
  assert.ok(blocked.reasons.some((r) => r.includes('note')));

  const passed = simulateTransition(DEFAULT_LEAD_BLUEPRINT, {
    currentState: 'New',
    transitionId: 'qualify',
    role: 'employee',
    isOwner: true,
    fields: { summary: 'Enterprise deal' },
    note: 'Qualified on call',
    checkedItems: ['Verified budget', 'Confirmed decision maker'],
  });
  assert.equal(passed.ok, true);
  assert.equal(passed.nextState, 'Qualified');
  assert.ok(passed.afterSummary.some((a) => a.includes('Schedule discovery call')));
  assert.match(summarizeBlueprint(DEFAULT_LEAD_BLUEPRINT), /5 stages/);
});
