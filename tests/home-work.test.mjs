import test from 'node:test';
import assert from 'node:assert/strict';
import { daysBetween, homeWork, monthStart } from '../src/lib/ux/work.ts';

test('month and day arithmetic crosses year ends', () => {
  assert.equal(monthStart('2026-12-22'), '2026-12-01'); assert.equal(monthStart('2026-01-31', -1), '2025-12-01');
  assert.equal(daysBetween('2026-12-20', '2026-12-22'), 2); assert.equal(daysBetween('2026-12-23', '2026-12-22'), 0);
});

/** Records every filter and answers from a small table of canned replies. */
const fake = replies => { const log = []; return { log, from(table) { const seen = { table, filters: [] }; log.push(seen); const b = new Proxy({}, { get: (_, k) => k === 'then' ? (ok, no) => Promise.resolve(replies(seen)).then(ok, no) : (...a) => { seen.filters.push([k, ...a]); return b; } }); return b; } }; };
const has = (s, ...f) => s.filters.some(x => JSON.stringify(x) === JSON.stringify(f));

test('home numbers: one person or the whole team, days in the workspace time zone, won deals split by month', async () => {
  const replies = s => s.table === 'tasks' ? { data: has(s, 'lt', 'due_date', '2026-12-22') ? [{ id: 't1', title: 'Call', due_date: '2026-12-19', lead_id: 'l1', owner_id: 'u1' }] : [], count: has(s, 'lt', 'due_date', '2026-12-22') ? 515 : 0 }
    : s.table === 'crm_calls' ? { count: 7 } : s.table === 'crm_lead_list' ? { data: [{ id: 'l1', full_name: 'Sample', stage: 'New', phone: null }] }
    : { data: [{ amount: '100.50', currency: 'INR', updated_at: '2026-11-30T18:29:59Z' }, { amount: 200, currency: 'INR', updated_at: '2026-11-30T18:30:00Z' }] };
  const db = fake(replies), r = await homeWork(db, 'o1', 'u1', '2026-12-22', 'Asia/Kolkata');
  assert.equal(r.late.total, 515, 'the total is the real count, not the rows shown'); assert.deepEqual(r.late.rows[0], { id: 't1', title: 'Call', due: '2026-12-19', daysLate: 3, leadId: 'l1', person: 'Sample', phone: null, stage: 'New', ownerId: 'u1' });
  assert.deepEqual(r.won, { now: [{ amount: 200, currency: 'INR' }], before: [{ amount: 100.5, currency: 'INR' }] }, 'December starts at midnight in India'); assert.equal(r.callsMade, 7);
  assert.ok(db.log.every(s => has(s, 'eq', 'organization_id', 'o1')), 'every read names the workspace'); assert.ok(db.log.filter(s => s.table !== 'crm_lead_list').every(s => has(s, 'eq', 'owner_id', 'u1')));
  assert.ok(has(db.log.find(s => s.table === 'crm_calls'), 'gte', 'called_at', '2026-12-21T18:30:00.000Z'));
  const team = fake(replies); await homeWork(team, 'o1', null, '2026-12-22', 'UTC'); assert.ok(!team.log.some(s => s.filters.some(f => f[1] === 'owner_id')), 'the whole team: no owner filter');
});

test('a part that cannot be read is null, never a misleading zero', async () => {
  const r = await homeWork(fake(() => ({ data: null, count: null, error: { message: 'x' } })), 'o1', null, '2026-12-22', 'UTC'); assert.deepEqual(r, { today: null, late: null, callsMade: null, won: null });
});
