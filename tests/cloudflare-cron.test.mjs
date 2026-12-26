import test from 'node:test';
import assert from 'node:assert/strict';
import { runCronWindow } from '../src/lib/workers/cron.ts';
import { automationTick, maintenanceTick } from '../src/lib/workers/ticks.ts';

const clock = () => { let t = 1_000_000; return { now: () => t, sleep: async ms => { t += ms; } }; };
const base = c => ({ instance: 'cf-1', version: 'test', log: () => {}, now: c.now, sleep: c.sleep });

test('cron window loops a worker until the window ends, then stops', async () => {
  const c = clock(); let ticks = 0; const beats = [];
  const r = await runCronWindow({ ...base(c), windowMs: 50_000, heartbeat: async (n, s) => { beats.push([n, s.ticks]); },
    workers: [{ name: 'automation', pollMs: 5000, tick: async () => { ticks++; return { busy: false }; } }] });
  assert.equal(ticks, 10, '50 s window at a 5 s poll = 10 ticks');
  assert.equal(r.automation.ticks, 10);
  assert.ok(c.now() <= 1_000_000 + 50_000, 'never sleeps past the window');
  assert.equal(beats.at(-1)[1], 10, 'final heartbeat carries the totals');
});

test('a once-worker runs a single tick; a failing worker never stops the others', async () => {
  const c = clock(); let maint = 0, auto = 0;
  const r = await runCronWindow({ ...base(c), windowMs: 20_000, heartbeat: async () => {}, workers: [
    { name: 'maintenance', pollMs: 60_000, once: true, tick: async () => { maint++; return { busy: false }; } },
    { name: 'integrations', pollMs: 5000, once: true, tick: async () => { throw Object.assign(new Error('boom'), { code: 'PGRST301' }); } },
    { name: 'automation', pollMs: 5000, tick: async () => { auto++; return { busy: false }; } },
  ] });
  assert.equal(maint, 1); assert.ok(auto >= 4); assert.match(r.integrations.error, /boom/);
});

test('busy ticks run back to back without waiting for the poll interval', async () => {
  const c = clock(); let n = 0;
  await runCronWindow({ ...base(c), windowMs: 10_000, heartbeat: async () => {}, workers: [{ name: 'automation', pollMs: 5000, tick: async () => { n++; if (n >= 25) c.sleep(10_000); return { busy: true }; } }] });
  assert.equal(n, 25);
});

test('shared ticks call the same Postgres functions as before and surface errors with their code', async () => {
  const calls = [];
  const db = { rpc: async (fn, args) => { calls.push([fn, args]); return fn === 'automation_tick' ? { data: { dispatched: 2, runs: { done: 3, failed: 1 } }, error: null } : { data: { overdue_notifications: 1, reminders: { staff_sent: 2 } }, error: null }; } };
  assert.deepEqual(await automationTick(db, 7), { busy: true, stats: { dispatched: 2, runs: 4 } });
  assert.equal((await maintenanceTick(db)).stats.work_items, 3);
  assert.deepEqual(calls[0], ['automation_tick', { p_dispatch: 500, p_runs: 7 }]);
  const bad = { rpc: async () => ({ data: null, error: { message: 'nope', code: '42501' } }) };
  await assert.rejects(automationTick(bad), e => e.code === '42501');
});
