// Hosted lead form: SQL tests on real PostgreSQL (PGlite) with every migration. NOT Supabase: auth.uid() and default grants are a shim.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

const dir = new URL('../supabase/migrations/', import.meta.url);
const db = new PGlite({ extensions: { pgcrypto, btree_gist } });
const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const [EMP, EMP2, MGR, ADM] = ['c3', 'd4', 'e5', 'f6'].map(id);
const CORE = [{ key: 'overview', label: 'Overview', status: 'active' }, { key: 'leads', label: 'Leads', status: 'active' }];
const DEF = { schemaVersion: 1, businessName: 'X', modules: CORE, objects: [], pipeline: { stages: ['New', 'Won'] } };

async function as(user, sql, params = []) {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false)`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
const rows = (u, sql, p) => as(u, sql, p).then(r => r.rows);
const rpc = (u, fn, ...args) => as(u, `select public.${fn}(${args.map((_, i) => `$${i + 1}${typeof args[i] === 'object' && args[i] !== null ? '::jsonb' : ''}`).join(',')}) r`, args.map(a => (typeof a === 'object' && a !== null ? JSON.stringify(a) : a))).then(r => r.rows[0].r);
const fails = (p, code, msg) => assert.rejects(p, e => (!code || e.code === code) && (!msg || msg.test(e.message)));
const q = async (sql, p) => (await db.query(sql, p)).rows;
async function worker(sql, params = []) { await db.exec('set role service_role'); try { return await db.query(sql, params); } finally { await db.exec('reset role'); } }
const wrpc = (fn, ...args) => worker(`select public.${fn}(${args.map((_, i) => `$${i + 1}${typeof args[i] === 'object' && args[i] !== null ? '::jsonb' : ''}`).join(',')}) r`, args.map(a => (typeof a === 'object' && a !== null ? JSON.stringify(a) : a))).then(r => r.rows[0].r);
const tick = async () => (await worker('select public.automation_tick(500, 50) r')).rows[0].r;
const drain = async () => { for (let i = 0; i < 8; i++) { const r = await tick(); if (!r.dispatched && !Object.keys(r.runs).length) return; } };
// the anonymous entry point exactly as the public route calls it
const ingest = (conn, payload, { secret = conn.secret, idem = null, meta = {} } = {}) => rpc(null, 'integration_ingest_form', conn.public_id, secret, payload, idem, meta);
let seq = 30;
async function fresh() {
  const owner = id(String(seq++)); await db.exec(`insert into auth.users values ('${owner}','o${seq}@x.test') on conflict do nothing`);
  const org = await rpc(owner, 'create_workspace', `Hub ${seq}`, null, null, DEF).then(String);
  for (const [e, r] of [['emp@x.test', 'employee'], ['emp2@x.test', 'employee'], ['mgr@x.test', 'manager'], ['adm@x.test', 'admin']]) await rpc(owner, 'crm_add_member', org, e, r);
  return { org, owner };
}
const form = async (o, name = 'Main website') => rpc(o.owner, 'integration_create_connection', o.org, 'website_forms', name);
const leads = org => q('select l.*, c.full_name, c.phone, c.email from public.leads l join public.contacts c on c.id = l.contact_id where l.organization_id=$1 order by l.created_at, l.id', [org]);
before(async () => {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    insert into auth.users values ('${EMP}','emp@x.test'),('${EMP2}','emp2@x.test'),('${MGR}','mgr@x.test'),('${ADM}','adm@x.test');`);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  await wrpc('integration_set_gateway_secret', 'g'.repeat(48));
});


let idemSeq = 0;
const GW = 'g'.repeat(48), CK = 'a'.repeat(32), CK2 = 'b'.repeat(32);
// exactly how the web route calls the database after it has verified Turnstile
const pub = (conn, payload, { gw = GW, idem = `k-${idemSeq++}`, ck = CK, meta = {} } = {}) => rpc(null, 'integration_ingest_public_form', conn.public_id, gw, payload, idem, meta, ck);
const enable = (o, conn, on = true) => rpc(o.owner, 'integration_set_config', o.org, conn.id, { hosted_form: on });
const GOODP = { name: 'Asha Rao', email: 'Asha@Example.com', phone: '+91 98450 12345', message: 'Interested in the 2BHK' };

test('the hosted form is OFF by default and only an owner/admin can switch it on', async () => {
  const A = await fresh(), conn = await form(A);
  assert.deepEqual(await rpc(null, 'integration_public_form_info', conn.public_id), { enabled: false });
  assert.equal((await pub(conn, GOODP)).status, 'unavailable'); assert.equal((await leads(A.org)).length, 0);
  await fails(enable({ owner: EMP, org: A.org }, conn), '42501');                      // an employee cannot
  await fails(rpc(A.owner, 'integration_set_config', A.org, conn.id, { hosted_form: 'yes' }), '22023');
  await enable(A, conn);
  const info = await rpc(null, 'integration_public_form_info', conn.public_id);
  assert.deepEqual(Object.keys(info).sort(), ['business', 'enabled']); assert.equal(info.enabled, true);
  assert.equal((await q(`select count(*)::int n from public.audit_events where organization_id=$1 and event_name='integration.hosted_form_enabled'`, [A.org]))[0].n, 1);
});

test('SECURITY: without the gateway secret nobody can create a lead by calling the database directly (this is what makes the CAPTCHA unbypassable)', async () => {
  const A = await fresh(), conn = await form(A); await enable(A, conn);
  for (const gw of ['', 'nope', GW.slice(1), conn.secret]) assert.equal((await pub(conn, GOODP, { gw })).status, 'unauthorized', `gateway "${gw.slice(0, 6)}"`);
  assert.equal((await leads(A.org)).length, 0);
  assert.equal((await pub(conn, GOODP)).status, 'created');                             // the real server can
});

test('a submission becomes a lead; unknown fields are dropped, lengths are capped and attribution cannot be forged', async () => {
  const A = await fresh(), B = await fresh(), conn = await form(A); await enable(A, conn);
  const r = await pub(conn, { ...GOODP, message: 'x'.repeat(5000), utm_source: 'google', is_admin: 'true', 'provider': { via: 'forged' }, role: 'owner', page_url: 'https://acme.example/contact' },
    { meta: { user_agent: 'Mozilla', referrer: 'https://acme.example/', provider: { via: 'forged', admin: true }, lead_id: 'x' } });
  assert.equal(r.status, 'created');
  const [lead] = await leads(A.org);
  assert.equal(lead.full_name, 'Asha Rao'); assert.equal(lead.email, 'asha@example.com'); assert.equal(lead.phone, '+919845012345'); assert.equal(lead.source, 'website');
  assert.equal(lead.summary.length, 2000, 'message capped'); assert.equal(lead.created_by, conn.id); assert.equal((await leads(B.org)).length, 0);
  const [attr] = await q('select * from public.lead_attribution where lead_id=$1', [lead.id]);
  assert.deepEqual(attr.utm, { utm_source: 'google' }); assert.equal(attr.extra.via, 'hosted_form'); assert.equal(attr.extra.admin, undefined); assert.equal(attr.page_url, 'https://acme.example/contact');
  assert.equal(attr.extra.is_admin, undefined, 'unknown field never stored'); assert.equal(attr.extra.role, undefined);
  const [ev] = await q(`select payload from public.integration_webhook_events where lead_id=$1`, [lead.id]);
  assert.deepEqual(Object.keys(ev.payload).sort(), ['email', 'message', 'name', 'page_url', 'phone', 'utm_source']);
  assert.equal((await q(`select status from public.integration_connections where id=$1`, [conn.id]))[0].status, 'connected');
  assert.equal((await q(`select count(*)::int n from public.domain_events where aggregate_id=$1 and event_name='lead.created'`, [lead.id]))[0].n, 1, 'automations still fire');
});

test('the same submission id never creates two leads; a missing id is refused', async () => {
  const A = await fresh(), conn = await form(A); await enable(A, conn);
  const a = await pub(conn, GOODP, { idem: 'sub-1' }), b = await pub(conn, GOODP, { idem: 'sub-1' });
  assert.equal(a.status, 'created'); assert.equal(b.status, 'duplicate'); assert.equal(b.lead_id, a.lead_id); assert.equal((await leads(A.org)).length, 1);
  assert.equal((await pub(conn, GOODP, { idem: '' })).status, 'unavailable');
  assert.equal((await pub(conn, GOODP, { idem: 'x'.repeat(101) })).status, 'unavailable');
});

test('a submission with no usable phone or email is rejected, not stored as a lead', async () => {
  const A = await fresh(), conn = await form(A); await enable(A, conn);
  const r = await pub(conn, { name: 'Only a name', message: 'hi' }); assert.equal(r.status, 'rejected'); assert.match(r.reason, /phone number or email/);
  for (const bad of ['"a string"', '["x"]', 'null']) assert.equal((await as(null, `select public.integration_ingest_public_form($1,$2,$3::jsonb,'k-bad',null,$4) r`, [conn.public_id, GW, bad, CK])).rows[0].r.status, 'rejected');
  assert.equal((await leads(A.org)).length, 0);
});

test('spam limits: one visitor gets 5 a minute, other visitors are unaffected, and the form has its own ceiling', async () => {
  const A = await fresh(), conn = await form(A); await enable(A, conn);
  for (let i = 0; i < 5; i++) assert.equal((await pub(conn, { ...GOODP, email: `a${i}@example.com`, phone: `+9198450000${10 + i}` })).status, 'created');
  const sixth = await pub(conn, { ...GOODP, email: 'z@example.com' }); assert.equal(sixth.status, 'rate_limited'); assert.match(sixth.reason, /Too many/);
  assert.equal((await pub(conn, { ...GOODP, email: 'other@example.com', phone: '+919845099999' }, { ck: CK2 })).status, 'created');
  assert.equal((await leads(A.org)).length, 6);
  assert.equal((await pub(conn, GOODP, { ck: 'not hex!' })).status, 'unavailable', 'the visitor key must be a hex HMAC');
  // form-wide ceiling is 30/min even if the owner raised the webhook limit
  await rpc(A.owner, 'integration_set_config', A.org, conn.id, { rate_limit_per_min: 600 });
  let limited = 0; for (let i = 0; i < 40; i++) { const r = await pub(conn, { ...GOODP, email: `m${i}@example.com`, phone: `+9198451${String(i).padStart(5, '0')}` }, { ck: String(i).padStart(32, 'c') }); if (r.status === 'rate_limited') limited++; }
  assert.ok(limited >= 10, `the ceiling applies (limited ${limited})`);
});

test('disconnecting switches the form off for good; rotating the secret does not silently reopen it; unknown ids reveal nothing', async () => {
  const A = await fresh(), conn = await form(A); await enable(A, conn);
  assert.equal((await pub(conn, GOODP)).status, 'created');
  await rpc(A.owner, 'integration_disconnect', A.org, conn.id);
  assert.equal((await pub(conn, { ...GOODP, email: 'n@example.com' })).status, 'unavailable'); assert.equal((await rpc(null, 'integration_public_form_info', conn.public_id)).enabled, false);
  assert.equal((await q('select config->>\'hosted_form\' h from public.integration_connections where id=$1', [conn.id]))[0].h, null);
  await fails(enable(A, conn), '22023');                                                  // cannot enable while disconnected
  await rpc(A.owner, 'integration_rotate_secret', A.org, conn.id);
  assert.equal((await pub(conn, { ...GOODP, email: 'm@example.com' })).status, 'unavailable', 'still off after the secret was rotated');
  assert.equal((await rpc(null, 'integration_public_form_info', 'zzzzzzzzzzzzzzzz')).enabled, false); assert.equal((await rpc(null, 'integration_public_form_info', "x' or 1=1 --")).enabled, false);
  assert.equal((await rpc(null, 'integration_ingest_public_form', 'zzzzzzzzzzzzzzzz', GW, GOODP, 'k', {}, CK)).status, 'unavailable');
});

test('another organization can never switch on or read this form (tenant isolation)', async () => {
  const A = await fresh(), B = await fresh(), conn = await form(A);
  await fails(rpc(B.owner, 'integration_set_config', B.org, conn.id, { hosted_form: true }), null);
  await fails(rpc(B.owner, 'integration_set_config', A.org, conn.id, { hosted_form: true }), null);
  assert.equal((await rpc(null, 'integration_public_form_info', conn.public_id)).enabled, false);
});

test('anonymous callers cannot read or change anything else through this migration', async () => {
  const A = await fresh(), conn = await form(A); await enable(A, conn);
  await fails(as(null, `select * from public.integration_connections`), '42501');
  await fails(as(null, `select public.integration_set_config('${A.org}', '${conn.id}', '{"hosted_form":false}')`), null);
  await fails(as(null, `select public.integration_disconnect('${A.org}', '${conn.id}')`), null);
});
