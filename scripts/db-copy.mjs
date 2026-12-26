// Copies the workspace data and login users from one Supabase project to another (used to change region: a project's region cannot be edited, only replaced).
//   SOURCE_DATABASE_URL=… TARGET_DATABASE_URL=… node scripts/db-copy.mjs --source-ref <ref> --target-ref <ref>            # PLAN ONLY (default): changes nothing
//   … --apply    # copies. The source is opened in a READ ONLY transaction and is never written.
// The target must already have the migrations (scripts/db-apply.mjs) and no organizations. Everything is written in ONE transaction and compared row by row (checksums) before it commits:
// any difference rolls the whole copy back. Signed-in sessions are not copied, so people sign in once more; passwords keep working. Storage objects and stored secrets are outside this script.
import pg from 'pg';
import { describeTarget, loadEnvFile, actAsOwner } from './lib/target.mjs';

const arg = n => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : undefined; }; const apply = process.argv.includes('--apply');
const stop = (m, code = 2) => { console.error(`REFUSED: ${m}`); process.exit(code); };
loadEnvFile(arg('--env-file'));
const conf = (name, ref) => {
  const url = process.env[name] || (name === 'TARGET_DATABASE_URL' ? process.env.STAGING_DATABASE_URL : undefined); if (!url) stop(`Set ${name}.`);
  let t; try { t = describeTarget(url); } catch { stop(`${name} is not a valid database URL.`); }
  if (!t.local && (!t.ref || t.ref !== ref)) stop(`${name} does not point at the project named on the command line.`);
  return { url, ...t };
};
const S = conf('SOURCE_DATABASE_URL', arg('--source-ref')); const T = conf('TARGET_DATABASE_URL', arg('--target-ref'));
if (S.local ? S.url === T.url : S.ref === T.ref) stop('Source and target are the same database.');
const open = async t => { const c = new pg.Client({ connectionString: t.url, ssl: t.local ? false : { rejectUnauthorized: false } }); await c.connect(); await actAsOwner(c, t.url); return c; };
const id = s => `"${s.replaceAll('"', '""')}"`;
const LEDGER = 'optizen_schema_migrations'; const AUTH = ['users', 'identities']; const BATCH = 500;

const tables = async c => (await c.query(`select n.nspname s, c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r','p') and not c.relispartition and ((n.nspname = 'public' and c.relname <> $1) or (n.nspname = 'auth' and c.relname = any($2))) order by 1, 2`, [LEDGER, AUTH])).rows;
const columns = async (c, s, t) => (await c.query(`select attname n, attgenerated <> '' gen, attidentity <> '' ident, attnotnull and not atthasdef and attidentity = '' req from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped order by attnum`, [`${id(s)}.${id(t)}`])).rows;
const rowExpr = cols => `jsonb_build_array(${cols.map(c => `to_jsonb(${id(c)})`).reduce((a, x, i) => { (a[Math.floor(i / 90)] ??= []).push(x); return a; }, []).map(g => `jsonb_build_array(${g.join(',')})`).join(',')})::text`;
const digest = async (c, s, t, cols) => (await c.query(`select count(*)::int n, md5(coalesce(string_agg(h, '' order by h collate "C"), '')) h from (select md5(${rowExpr(cols)}) h from ${id(s)}.${id(t)}) x`)).rows[0];
const settle = async c => { await c.query(`set local timezone = 'UTC'`); await c.query(`set local extra_float_digits = 3`); await c.query('set local statement_timeout = 0'); };

const src = await open(S), dst = await open(T); let failed = null;
try {
  await src.query('begin isolation level repeatable read read only'); await dst.query(apply ? 'begin' : 'begin read only'); await settle(src); await settle(dst);
  const [a, b] = [await tables(src), await tables(dst)]; const key = r => `${r.s}.${r.t}`; const have = new Set(b.map(key));
  const missing = a.filter(r => !have.has(key(r))); const plan = []; const problems = [];
  for (const r of missing) { const n = (await src.query(`select count(*)::int n from ${id(r.s)}.${id(r.t)}`)).rows[0].n; if (n) problems.push(`${key(r)} has ${n} rows but does not exist in the target`); }
  for (const r of a.filter(r => have.has(key(r)))) {
    const sc = await columns(src, r.s, r.t), dc = await columns(dst, r.s, r.t); const names = new Set(sc.filter(c => !c.gen).map(c => c.n)), into = new Set(dc.filter(c => !c.gen).map(c => c.n));
    const cols = dc.filter(c => into.has(c.n) && names.has(c.n)).map(c => c.n); const { n } = (await src.query(`select count(*)::int n from ${id(r.s)}.${id(r.t)}`)).rows[0];
    for (const c of sc.filter(c => !c.gen && !into.has(c.n))) { const k = (await src.query(`select count(${id(c.n)})::int n from ${id(r.s)}.${id(r.t)}`)).rows[0].n; if (k) problems.push(`${key(r)}.${c.n} holds ${k} values but does not exist in the target`); }
    if (n) for (const c of dc.filter(c => c.req && !names.has(c.n))) problems.push(`${key(r)}.${c.n} is required in the target but missing in the source`);
    plan.push({ ...r, cols, n, ident: dc.filter(c => c.ident).map(c => c.n) });
  }
  if ((await dst.query('select exists (select 1 from public.organizations) x')).rows[0].x) problems.push('the target already has organizations; this copy only fills an empty project');
  if ((await dst.query('select exists (select 1 from auth.users) x')).rows[0].x) problems.push('the target already has login users; this copy only fills an empty project');
  const total = plan.reduce((x, r) => x + r.n, 0); console.log(`${plan.length} tables, ${total} rows${apply ? '' : ' (PLAN ONLY: pass --apply to copy)'}.`);
  for (const r of plan) if (r.n) console.log(`  ${key(r)}: ${r.n}`);
  if (problems.length) { problems.forEach(p => console.error(`  PROBLEM ${p}`)); throw new Error('Nothing was copied. Resolve the problems above first.'); }
  if (apply) {
    await dst.query('set local session_replication_role = replica'); // rows arrive as they are: no triggers, no duplicate events, any table order
    const pub = plan.filter(r => r.s === 'public'); await dst.query(`truncate ${b.filter(r => r.s === 'public').map(r => `${id(r.s)}.${id(r.t)}`).join(', ')}`); // rows seeded by migrations; the source has its own. Includes tables only the target has: they may reference these
    for (const r of plan) {
      if (!r.n) continue; const list = r.cols.map(id).join(', '), name = `${id(r.s)}.${id(r.t)}`;
      await src.query(`declare cur no scroll cursor for select row_to_json(x)::text j from (select ${list} from ${name}) x`);
      for (;;) { const { rows } = await src.query(`fetch ${BATCH} from cur`); if (!rows.length) break; await dst.query(`insert into ${name} (${list}) overriding system value select ${list} from json_populate_recordset(null::${name}, $1::json)`, [`[${rows.map(x => x.j).join(',')}]`]); }
      await src.query('close cur');
    }
    for (const r of pub) for (const col of (await dst.query(`select attname n, pg_get_serial_sequence($1, attname) q from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped`, [`${id(r.s)}.${id(r.t)}`])).rows) if (col.q) {
      const from = (await src.query('select pg_get_serial_sequence($1, $2) q', [`${id(r.s)}.${id(r.t)}`, col.n])).rows[0].q; if (!from) continue;
      const v = (await src.query(`select last_value::text v, is_called c from ${from}`)).rows[0]; await dst.query('select setval($1::regclass, $2::bigint, $3)', [col.q, v.v, v.c]);
    }
    const bad = []; for (const r of plan) { const x = await digest(src, r.s, r.t, r.cols), y = await digest(dst, r.s, r.t, r.cols); if (x.n !== y.n || x.h !== y.h) bad.push(`${key(r)}: source ${x.n}, target ${y.n}${x.n === y.n ? ', contents differ' : ''}`); }
    // Triggers were off, so foreign keys were not checked on the way in. Check every one now.
    for (const f of (await dst.query(`select conname, conrelid::regclass::text child, confrelid::regclass::text parent, (select array_agg(quote_ident(attname) order by o) from unnest(conkey) with ordinality k(n, o) join pg_attribute on attrelid = conrelid and attnum = n) ck, (select array_agg(quote_ident(attname) order by o) from unnest(confkey) with ordinality k(n, o) join pg_attribute on attrelid = confrelid and attnum = n) pk from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace`)).rows) {
      const n = (await dst.query(`select count(*)::int n from ${f.child} c where ${f.ck.map(k => `c.${k} is not null`).join(' and ')} and not exists (select 1 from ${f.parent} p where ${f.ck.map((k, i) => `p.${f.pk[i]} = c.${k}`).join(' and ')})`)).rows[0].n; if (n) bad.push(`${f.conname}: ${n} rows point at something missing`);
    }
    if (bad.length) { bad.forEach(m => console.error(`  MISMATCH ${m}`)); throw new Error('The copy did not match the source and was rolled back.'); }
    await dst.query('commit'); console.log(`Done: ${total} rows copied, every table matches the source.`);
  }
} catch (e) { failed = e; await dst.query('rollback').catch(() => {}); } finally { await src.query('rollback').catch(() => {}); await src.end(); await dst.end(); }
if (failed) { console.error(`FAILED: ${failed.message}`); process.exit(1); }
