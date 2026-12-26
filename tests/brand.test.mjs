// A business's own name, logo and web address (migration 0059): real PostgreSQL (PGlite) with every migration. auth.uid() is a shim, not Supabase.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { logoUrl, slugFromHost } from '../src/lib/workspace/brand.ts';
import { invoicePdf } from '../src/lib/billing/pdf.ts';

const dir = new URL('../supabase/migrations/', import.meta.url);
const db = new PGlite({ extensions: { pgcrypto, btree_gist } });
const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const [EMP, EMP2, MGR, ADM] = ['c3', 'd4', 'e5', 'f6'].map(id);
const BASE = { schemaVersion: 1, businessName: 'X', modules: [{ key: 'overview', label: 'Overview', status: 'active' }, { key: 'leads', label: 'Leads', status: 'active' }], objects: [], pipeline: { stages: ['New', 'Won'] } };
// businesses that were there before the migration: same name twice, a reserved word, a name with no Latin letters
const OLD = [['a1', 'Clinic Living'], ['a2', 'Clinic Living'], ['a3', 'Admin'], ['a4', 'क्लिनिक']].map(([n, name]) => `insert into public.organizations (id, name) values ('${id(n)}', '${name}');`).join('');

async function as(user, sql, params = []) {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false)`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
const q = async (sql, p) => (await db.query(sql, p)).rows;
const rows = (u, sql, p) => as(u, sql, p).then(r => r.rows);
const isJson = v => v !== null && typeof v === 'object';
// the API layer casts a JSON list to the parameter's own type; the one text[] parameter needs the same here
const TEXT_LISTS = new Set(['p_tax_keys']);
const cast = (k, v) => (TEXT_LISTS.has(k) ? '::text[]' : isJson(v) ? '::jsonb' : '');
const mkRpc = user => async (fn, args = {}) => {
  const keys = Object.keys(args);
  try { const r = await as(user, `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}${cast(k, args[k])}`).join(', ')}) r`, keys.map(k => (isJson(args[k]) && !TEXT_LISTS.has(k) ? JSON.stringify(args[k]) : args[k]))); return { data: r.rows[0].r, error: null }; }
  catch (e) { return { data: null, error: { code: e.code, message: e.message } }; }
};
const call = (u, fn, args) => mkRpc(u)(fn, args);
const ok = async p => { const r = await p; assert.ifError(r.error); return r.data; };
const bad = async (p, code, re) => { const r = await p; assert.ok(r.error, 'expected an error'); if (code) assert.equal(r.error.code, code, r.error.message); if (re) assert.match(r.error.message, re); return r.error; };

const png = (w, h, fill = 0) => {
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.alloc((w * 4 + 1) * h, fill))), chunk('IEND', Buffer.alloc(0))]);
};
let seq = 50;
async function fresh(name) {
  const owner = id(String(seq++)); await db.exec(`insert into auth.users values ('${owner}','o${seq}@x.test')`);
  const org = String(await ok(call(owner, 'create_workspace', { p_name: name, p_description: null, p_preset: null, p_definition: BASE })));
  for (const [e, r] of [['emp@x.test', 'employee'], ['mgr@x.test', 'manager'], ['adm@x.test', 'admin']]) await ok(call(owner, 'crm_add_member', { p_org: org, p_email: e, p_role: r }));
  return { org, owner };
}
const orgRow = async org => (await q('select name, slug, logo_version from public.organizations where id=$1', [org]))[0];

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
  const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) { if (f.startsWith('0059')) await db.exec(OLD); await db.exec(readFileSync(new URL(f, dir), 'utf8')); }
});

test('existing and new businesses get their own address', async () => {
  const s = Object.fromEntries((await q('select id, slug from public.organizations')).map(r => [r.id.slice(-2), r.slug]));
  assert.deepEqual([s.a1, s.a2, s.a3], ['clinicliving', 'clinicliving2', 'admin2']); assert.match(s.a4, /^team[0-9a-f]{6}$/);
  const o = await fresh('Clinic Living'); assert.equal((await orgRow(o.org)).slug, 'clinicliving3');
});

test('only owners and admins change the name and address, and only to a free, valid one', async () => {
  const o = await fresh('Glow Skin'), other = await fresh('Other Shop');
  for (const u of [EMP, MGR, other.owner, null]) await bad(call(u, 'brand_save', { p_org: o.org, p_name: 'Mine', p_slug: 'mine' }), '42501');
  for (const slug of ['ab', '-abc', 'abc-', 'a b c', 'a.bc', 'x'.repeat(41), '']) await bad(call(o.owner, 'brand_save', { p_org: o.org, p_name: 'Glow', p_slug: slug }), '22023');
  await bad(call(o.owner, 'brand_save', { p_org: o.org, p_name: 'Glow', p_slug: 'www' }), '22023', /not available/);
  await bad(call(o.owner, 'brand_save', { p_org: o.org, p_name: 'Glow', p_slug: 'othershop' }), '22023', /taken/);
  await bad(call(o.owner, 'brand_save', { p_org: o.org, p_name: ' G ', p_slug: 'glow' }), '22023');
  assert.deepEqual(await orgRow(o.org), { name: 'Glow Skin', slug: 'glowskin', logo_version: null }, 'refused changes leave nothing behind');
  await ok(call(ADM, 'brand_save', { p_org: o.org, p_name: '  Glow   Clinic ', p_slug: ' Glow-Clinic ' }));
  assert.deepEqual(await orgRow(o.org), { name: 'Glow Clinic', slug: 'glow-clinic', logo_version: null });
});

test('a new name reaches the live setup, keeps history and keeps a saved draft publishable', async () => {
  const o = await fresh('Old Name'); await ok(call(o.owner, 'save_workspace_draft', { p_org: o.org, p_definition: { ...BASE, businessName: 'Old Name', pipeline: { stages: ['Fresh', 'Won'] } } }));
  const list = () => q('select revision, status, definition from public.workspace_configuration_versions where organization_id=$1 order by revision', [o.org]);
  const was = await list();
  await ok(call(o.owner, 'brand_save', { p_org: o.org, p_name: 'New Name', p_slug: 'newname' }));
  const now = await list(), live = now.filter(v => v.status === 'published');
  assert.equal(now.length, was.length + 1); assert.equal(live.length, 1); assert.equal(live[0].definition.businessName, 'New Name'); assert.deepEqual(live[0].definition.pipeline.stages, ['New', 'Won'], 'the draft is not published by a rename');
  assert.equal(now.at(-1).status, 'draft'); await ok(call(o.owner, 'publish_workspace_config', { p_org: o.org }));
  const last = (await list()).find(v => v.status === 'published'); assert.equal(last.definition.businessName, 'New Name'); assert.deepEqual(last.definition.pipeline.stages, ['Fresh', 'Won']);
});

test('the logo is a small PNG, set and removed by owners and admins only', async () => {
  const o = await fresh('Logo Co'), good = png(32, 16);
  await bad(call(MGR, 'brand_logo_save', { p_org: o.org, p_png: good.toString('base64') }), '42501');
  for (const no of [Buffer.from('<svg onload=alert(1)>'.repeat(9)).toString('base64'), '***', '', png(1025, 1).toString('base64'), Buffer.concat([good, Buffer.alloc(205000)]).toString('base64')]) await bad(call(o.owner, 'brand_logo_save', { p_org: o.org, p_png: no }), '22023');
  const v = await ok(call(o.owner, 'brand_logo_save', { p_org: o.org, p_png: good.toString('base64') })); assert.match(v, /^[0-9a-f]{12}$/);
  assert.deepEqual(await ok(call(null, 'public_brand', { p_slug: 'LogoCo' })), { name: 'Logo Co', slug: 'logoco', logo: v });
  assert.equal(await ok(call(null, 'public_brand_logo', { p_slug: 'logoco' })), good.toString('base64'));
  assert.equal(await ok(call(null, 'public_brand', { p_slug: 'nobody' })), null);
  await bad(as(o.owner, 'select * from public.organization_logos').then(data => ({ data }), error => ({ error })), '42501');
  await ok(call(o.owner, 'brand_logo_save', { p_org: o.org, p_png: null })); assert.equal((await orgRow(o.org)).logo_version, null); assert.equal(await ok(call(null, 'public_brand_logo', { p_slug: 'logoco' })), null);
});

test('the address in the browser names the business', () => {
  const at = h => slugFromHost(h, 'optezen.com');
  assert.equal(at('ClinicLiving.optezen.com:443'), 'clinicliving');
  for (const h of ['optezen.com', 'www.optezen.com', 'a.b.optezen.com', 'clinic.optezen.com.evil.test', 'cliniooptezen.com', '', null]) assert.equal(at(h), null, String(h));
  assert.equal(slugFromHost('clinic.optezen.com', ''), null, 'off until a domain is set');
  assert.equal(logoUrl({ slug: 'a-b', logo: '0123456789ab' }), '/api/public/brand/logo?s=a-b&v=0123456789ab'); assert.equal(logoUrl({ slug: 'a-b', logo: null }), undefined);
});

test('a bill carries the logo, and a broken one never stops the bill', async () => {
  const snap = { number: 'INV-1', business: 'Logo Co', currency: 'INR', issue_date: '2026-12-26', due_date: '2026-12-31', bill_to: { name: 'Asha' }, lines: [{ description: 'Visit', quantity: 1, unit_price: 500, discount: 0, net: 500, tax: 0, line_total: 500 }], subtotal: 500, discount_total: 0, tax_total: 0, total: 500 }; const plain = await invoicePdf(snap), withLogo = await invoicePdf(snap, png(32, 16));
  assert.ok(!plain.toString('latin1').includes('/Subtype /Image')); assert.ok(withLogo.toString('latin1').includes('/Subtype /Image'));
  const good = png(32, 16);
  for (const broken of [Buffer.from('not a picture'), png(32, 16, 0x7f), good.subarray(0, 60), Buffer.alloc(0)]) { const b = (await invoicePdf(snap, broken)).toString('latin1'); assert.ok(b.startsWith('%PDF-') && b.trimEnd().endsWith('%%EOF') && !b.includes('/Subtype /Image')); }
});
