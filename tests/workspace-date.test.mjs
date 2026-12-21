import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceDate } from '../src/lib/ux/workspace-date.ts';

test('follow-ups use the workspace calendar day on either side of UTC midnight', () => {
  const now = new Date('2026-12-21T19:00:00Z');
  assert.equal(workspaceDate('Asia/Kolkata', now), '2026-12-22');
  assert.equal(workspaceDate('America/Los_Angeles', now), '2026-12-21');
  assert.equal(workspaceDate('Invalid/Zone', now), '2026-12-21');
});
