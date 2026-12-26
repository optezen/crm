import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contactFilterCount, contactQuery, filterContacts, parseContactParams } from '../src/lib/crm/contact-list.ts';

const OWNER = '11111111-1111-4111-8111-111111111111';
const calls = (search, me = { userId: 'me', timeZone: 'UTC' }) => { const log = []; const q = new Proxy({}, { get: (_, k) => (...a) => { log.push([k, ...a]); return q; } }); filterContacts(q, parseContactParams(search), me); return log; };

test('views people saved earlier still read and write the same address', () => {
  for (const s of ['view=mine', `view=deals&q=asha&owner=${OWNER}&tag=VIP&source=Website&sort=name&dir=asc`]) assert.equal(contactQuery(parseContactParams(Object.fromEntries(new URLSearchParams(s)))), s);
  assert.equal(contactQuery(parseContactParams({ page: '3', view: 'nope', sort: 'x' })), 'page=3');
});
test('odd input cannot break out of the search or reach the database as a bad id', () => {
  const p = parseContactParams({ q: 'a),id.eq.(1', owner: 'x', account: "1' or 1", from: '2026-02-31', page: '-4' });
  assert.doesNotMatch(p.q, /[(),]/); assert.deepEqual([p.owner, p.account, p.from, p.page], ['', '', '', 1]); assert.equal(contactFilterCount(p), 0);
});
test('every setting reaches the query', () => {
  const log = calls({ view: 'mine', q: '98450 12', owner: 'none', tag: 'VIP', source: 'Web', phone: 'missing', email: 'present', from: '2026-01-01', to: '2026-01-02', sort: 'name', dir: 'asc' });
  assert.ok(log.some(c => c[0] === 'or' && c[1].includes('full_name.ilike.%98450 12%') && c[1].includes('phone.ilike.%9845012%')));
  for (const want of [['eq', 'owner_id', 'me'], ['is', 'owner_id', null], ['contains', 'tags', ['VIP']], ['ilike', 'lead_source', '%Web%'], ['is', 'phone', null], ['not', 'email', 'is', null], ['gte', 'created_at', '2026-01-01T00:00:00.000Z'], ['lt', 'created_at', '2026-01-03T00:00:00.000Z'], ['order', 'full_name', { ascending: true }]]) assert.ok(log.some(c => JSON.stringify(c) === JSON.stringify(want)), JSON.stringify(want));
});
test('the export filters exactly like the page', () => {
  for (const f of ['page.tsx', 'export/route.ts']) assert.match(readFileSync(`src/app/(app)/work/contacts/${f}`, 'utf8'), /filterContacts\(/);
});
