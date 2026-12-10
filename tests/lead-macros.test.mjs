import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEAD_MACROS } from '../src/lib/crm/macros.ts';

test('built-in lead macros keep their note and task definitions on the server', () => {
  assert.equal(LEAD_MACROS.length, 3);
  for (const macro of LEAD_MACROS) {
    assert.ok(macro.name.length > 0 && macro.name.length <= 100);
    assert.ok(macro.note.length > 0 && macro.note.length <= 2000);
    assert.ok(macro.taskTitle.length > 0 && macro.taskTitle.length <= 200);
    assert.ok(Number.isInteger(macro.taskDueDays) && macro.taskDueDays >= 0 && macro.taskDueDays <= 365);
  }
});

test('macro server action accepts only a lead id and a known macro name', () => {
  const action = readFileSync('src/app/(app)/work/leads/macro-actions.ts', 'utf8');
  assert.match(action, /input: unknown/);
  assert.match(action, /isUuid\(leadId\)/);
  assert.match(action, /LEAD_MACROS\.find\(item => item\.name === macroName\)/);
  assert.match(action, /p_note: macro\.note/);
  assert.match(action, /p_task_title: macro\.taskTitle/);
  assert.match(action, /p_task_due_days: macro\.taskDueDays/);
  assert.match(action, /p_new_stage: null/);
  assert.doesNotMatch(action, /raw\.(note|taskTitle|taskDueDays|newStage)/);
});

test('the UI sends only the lead id and selected built-in macro name', () => {
  const ui = readFileSync('src/components/crm/LeadMacrosBar.tsx', 'utf8');
  assert.match(ui, /LEAD_MACROS\.map/);
  assert.match(ui, /macroName: m\.name/);
  assert.doesNotMatch(ui, /note: m\.note|taskTitle: m\.taskTitle|taskDueDays: m\.taskDueDays/);
});
