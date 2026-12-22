import test from 'node:test';
import assert from 'node:assert/strict';
import { dueBucket, taskStatusLabel, taskStatusOf, taskPriorityLabel, taskRepeatLabel } from '../src/lib/crm/task-labels.ts';

test('a to-do sits under the right heading, across month ends', () => {
  const t = '2026-12-30';
  for (const [due, want] of [['2026-12-29', 'late'], [t, 'today'], ['2026-12-31', 'tomorrow'], ['2027-01-01', 'week'], ['2027-01-06', 'week'], ['2027-01-07', 'later']]) assert.equal(dueBucket(due, t, false), want, due);
  assert.equal(dueBucket('2026-01-01', t, true), 'done', 'a finished to-do is never late');
});
test('stored codes read as plain words, and older rows still get a status', () => {
  assert.equal(taskStatusLabel('deferred'), 'On hold'); assert.equal(taskStatusLabel(null), 'Not started'); assert.equal(taskPriorityLabel('highest'), 'Very high'); assert.equal(taskRepeatLabel(null), 'Does not repeat');
  assert.equal(taskStatusOf({ status: 'done', task_status: 'in_progress' }), 'completed'); assert.equal(taskStatusOf({ status: 'open' }), 'not_started');
});
