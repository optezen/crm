import test from 'node:test';
import assert from 'node:assert/strict';
import { localSetup, suggestSetup, starterDashboard } from '../src/lib/workspace/first-dashboard.ts';

test('a short description needs no separate name and does not create sample customers', () => {
  const setup = localSetup('Dental clinic');
  assert.equal(setup.businessName, 'My business');
  assert.equal(setup.objects[0].label, 'Patients');
  const dashboard = starterDashboard(setup);
  assert.equal(dashboard.p_visibility, 'personal');
  assert.equal(dashboard.p_widgets[1].query.source, 'records:patients');
  assert.ok(dashboard.p_widgets.every(w => w.query.metric.agg === 'count'));
});

test('a malformed provider plan cannot override the local setup or activate workflows', async () => {
  const text = 'Blossom is a salon';
  const local = localSetup(text);
  const fake = input => ({ complete: async () => ({ content: [{ type: 'tool_use', input }], usage: { inputTokens: 1, outputTokens: 2 } }) });
  const plan = { name: 'Invented company', stages: ['New', 'New'], records: [{ label: 'Bookings', fields: [{ label: 'Client', kind: 'text' }] }], automations: [{ enabled: true }] };
  assert.equal((await suggestSetup(fake(plan), text, local)).config, null);
  const { config } = await suggestSetup(fake({ ...plan, stages: ['New', 'Booked'] }), text, local);
  assert.equal(config.businessName, 'Blossom');
  assert.equal(config.automations, undefined);
});
