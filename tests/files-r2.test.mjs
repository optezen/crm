// SQL-level tests: real PostgreSQL engine (PGlite/WASM) running the real migration files.
// NOT Supabase: the `auth` schema, auth.uid() and Supabase's default grants are a small shim (below).
// Proves migrations apply and RLS/privileges/triggers behave; does not prove GoTrue, PostgREST or the Next.js app.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

const dir = new URL('../supabase/migrations/', import.meta.url);
const db = new PGlite({ extensions: { pgcrypto, btree_gist } });
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', C = '00000000-0000-0000-0000-00000000000c';
const def = (n = 'X') => ({ schemaVersion: 1, businessName: n, modules: [{ key: 'overview', label: 'Overview', status: 'active' }, { key: 'leads', label: 'Leads', status: 'active' }], objects: [], pipeline: { stages: ['a', 'b'] } });

// Run one statement as a role/user, like PostgREST does (role switch + JWT claim), then reset.
async function as(user, sql, params = []) {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false)`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
const rejects = (p, code) => assert.rejects(p, e => (code ? e.code === code : true));
const create = (user, name = 'Org', desc = null, d = def(name)) => as(user, 'select public.create_workspace($1,$2,null,$3::jsonb) id', [name, desc, JSON.stringify(d)]).then(r => r.rows[0].id);

before(async () => {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    -- Supabase's default privileges, so revokes in 0003 are meaningful:
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    insert into auth.users values ('${A}'), ('${B}'), ('${C}');`);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
});


const ok = (p) => p.then(r => r.rows);
test('files: members start uploads, R2 keys hold no names, others cannot read or confirm', async () => {
  const org = await create(A, 'Files Org');
  const [{ id, object_key }] = await ok(as(A, "select * from public.file_begin_upload($1, 'Report ../x.pdf', 'application/pdf', 1000)", [org]));
  assert.match(object_key, new RegExp(`^org/${org}/\\d{4}/\\d{2}/${id}$`));
  assert.equal((await ok(as(A, 'select count(*)::int n from public.files')))[0].n, 0, 'pending files are not listed');
  assert.equal((await ok(as(B, 'select public.file_mark_ready($1) r', [id])))[0].r, false, 'only the uploader confirms');
  assert.equal((await ok(as(A, 'select * from public.file_pending($1)', [id])))[0].size_bytes, 1000);
  assert.equal((await ok(as(A, 'select public.file_mark_ready($1) r', [id])))[0].r, true);
  assert.equal((await ok(as(A, 'select public.file_mark_ready($1) r', [id])))[0].r, false, 'once only');
  const rows = await ok(as(A, 'select name, status from public.files'));
  assert.deepEqual(rows, [{ name: 'Report .._x.pdf', status: 'ready' }]);
  assert.equal((await ok(as(B, 'select count(*)::int n from public.files')))[0].n, 0, 'non-members see nothing');
  await rejects(as(B, "select * from public.file_begin_upload($1, 'a.png', 'image/png', 10)", [org]), '42501');
  await rejects(as(A, "insert into public.files (organization_id, object_key, name, content_type, size_bytes, uploaded_by) values ($1, 'k', 'n', 'image/png', 1, $2)", [org, A]), '42501');
});
test('files: type, size, record and delete rules', async () => {
  const org = await create(A, 'Files Rules');
  await rejects(as(A, "select * from public.file_begin_upload($1, 'x.svg', 'image/svg+xml', 10)", [org]), '22023');
  await rejects(as(A, "select * from public.file_begin_upload($1, 'x.png', 'image/png', 26214401)", [org]), '22023');
  await rejects(as(A, "select * from public.file_begin_upload($1, 'x.png', 'image/png', 10, 'lead', gen_random_uuid())", [org]), '42501');
  const lead = (await ok(as(A, "select public.crm_create_lead($1, 'File Lead', null, null, 'website', null, null, null) id", [org])))[0].id;
  const [{ id }] = await ok(as(A, "select * from public.file_begin_upload($1, 'p.jpg', 'image/jpeg', 10, 'lead', $2)", [org, lead]));
  await as(A, 'select public.file_mark_ready($1)', [id]);
  assert.equal((await ok(as(A, 'select public.file_delete($1) r', [id])))[0].r, true);
  assert.equal((await ok(as(A, 'select count(*)::int n from public.files where organization_id = $1', [org])))[0].n, 0);
  await rejects(as(A, 'select * from public.files_purge_claim(10)'), '42501');
  await db.exec("update public.files set deleted_at = now() - interval '2 hours'");
  const claim = (await db.query('select * from public.files_purge_claim(10)')).rows;
  assert.ok(claim.some(r => r.id === id));
  assert.equal((await db.query('select public.files_purge_done($1) n', [[id]])).rows[0].n, 1);
});
