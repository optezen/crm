import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handle } from '../supabase/functions/crm-integrations/handler.ts';

const token = 'test'.repeat(16);
const env = { CRM_SCHEDULER_SHA256: createHash('sha256').update(token).digest('hex') };
const request = (value = token) => new Request('https://example.invalid', { method: 'POST', headers: { 'x-crm-scheduler': value } });
test('scheduler fails closed before accessing privileged resources', async () => {
  for (const [req, settings] of [[request('x'.repeat(64)), env], [request(), {}], [request(''), env]]) {
    assert.equal((await handle(req, settings, () => assert.fail())).status, 401);
  }
});
test('default scheduled tick never claims leads, payments or messages', async () => {
  const calls = [];
  const response = await handle(request(), env, () => ({
    rpc: async (name, args) => { calls.push([name, args]); return { data: 0, error: null }; },
  }));
  assert.equal(response.status, 204);
  assert.deepEqual(calls.map(([name]) => name), ['integration_apply_status_events', 'worker_heartbeat']);
  assert.equal(calls[1][1].p_stats.outbound, false);
});
