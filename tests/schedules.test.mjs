import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SCHEDULE_BRANCHES } from '../src/lib/schedules/types.ts';
import { evaluateBranches, summarizeSchedule, validateSchedule } from '../src/lib/schedules/evaluate.ts';

test('validateSchedule accepts valid schedules and rejects invalid ones', () => {
  assert.equal(
    validateSchedule({
      name: 'Morning check',
      schedule_kind: 'daily',
      cron_config: { hour: 9, minute: 0 },
      branches: DEFAULT_SCHEDULE_BRANCHES,
    }).ok,
    true,
  );
  assert.equal(
    validateSchedule({
      name: 'Missing date field',
      schedule_kind: 'date_field',
      cron_config: {},
      branches: DEFAULT_SCHEDULE_BRANCHES,
    }).ok,
    false,
  );
});

test('evaluateBranches routes to IF branch or ELSE fallback cleanly', () => {
  const hitIf = evaluateBranches(DEFAULT_SCHEDULE_BRANCHES, { stage: 'New', source: 'website' });
  assert.equal(hitIf.matched?.id, 'branch_hot');

  const hitElse = evaluateBranches(DEFAULT_SCHEDULE_BRANCHES, { stage: 'Proposal', source: 'referral' });
  assert.equal(hitElse.matched?.id, 'branch_else');

  assert.match(summarizeSchedule('daily', { hour: 9, minute: 0 }, DEFAULT_SCHEDULE_BRANCHES), /Every day at 09:00/);
});
