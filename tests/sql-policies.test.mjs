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

test('all migrations apply in order', async () => {
  const r = await db.query(`select count(*)::int n from pg_tables where schemaname='public'`);
  assert.equal(r.rows[0].n, 92); // Includes lead form fields, business logos and the current accounts/deals, scheduling, automation, AI, operations and reporting schema.
});

test('lead stages cannot leave the published pipeline through direct updates', async () => {
  const org = await create(A, 'Stage Guard');
  const { rows } = await as(A, "select public.crm_create_lead($1, 'Stage Guard Lead', null, null, 'website', null, null, null) id", [org]);
  await rejects(db.query("update public.leads set stage = 'Demo' where id = $1", [rows[0].id]), '22023');
});

test('lead macros cannot bypass stage transition requirements and roll back their other effects', async () => {
  const definition = def('Macro Stage Guard');
  definition.pipeline.stageSettings = { b: { requires_assignee: true } };
  const org = await create(B, 'Macro Stage Guard', null, definition);
  const { rows: blockedRows } = await as(B, "select public.crm_create_lead($1, 'Unassigned Macro Lead', null, null, 'website', null, 'a', null) id", [org]);
  const blockedLead = blockedRows[0].id;
  await rejects(as(B,
    'select public.crm_run_macro($1,$2,$3,$4,$5,$6,$7)',
    [org, blockedLead, 'Forged macro', 'Do not persist this note', 'Do not persist this task', 1, 'b'],
  ), '22023');
  const blocked = await db.query(`
    select l.stage,
      (select count(*)::int from public.lead_activities where lead_id=$1 and kind='note') notes,
      (select count(*)::int from public.tasks where lead_id=$1) tasks
    from public.leads l where l.id=$1`, [blockedLead]);
  assert.deepEqual(blocked.rows[0], { stage: 'a', notes: 0, tasks: 0 });

  const { rows: allowedRows } = await as(B, "select public.crm_create_lead($1, 'Assigned Macro Lead', null, null, 'website', null, 'a', $2) id", [org, B]);
  const allowedLead = allowedRows[0].id;
  await as(B, 'select public.crm_run_macro($1,$2,$3,$4,$5,$6,$7)', [org, allowedLead, 'Assigned macro', null, null, 1, 'b']);
  const moved = await db.query("select stage from public.leads where id=$1", [allowedLead]);
  assert.equal(moved.rows[0].stage, 'b');
  const history = await db.query("select kind from public.lead_activities where lead_id=$1 and kind='stage_changed'", [allowedLead]);
  assert.equal(history.rows.length, 1);
});

test('lead conversion retries return the original account and deal', async () => {
  const org = await create(A, 'Conversion Retry');
  const { rows } = await as(A, "select public.crm_create_lead($1, 'Conversion Retry Lead', null, null, 'website', null, null, null) id", [org]);
  const leadId = rows[0].id;
  const convert = (account, deal) => as(A,
    'select public.crm_convert_lead($1,$2,$3,$4,0) result',
    [org, leadId, account, deal],
  ).then(r => r.rows[0].result);
  const first = await convert('Original Account', 'Original Deal');
  const retry = await convert('Duplicate Account', 'Duplicate Deal');
  assert.equal(first.status, 'ok');
  assert.equal(retry.status, 'already_converted');
  assert.equal(retry.account_id, first.account_id);
  assert.equal(retry.deal_id, first.deal_id);
  await assert.rejects(
    db.query("update public.leads set stage = 'b' where id = $1", [leadId]),
    e => e.code === '22023' && e.message.includes('Converted leads cannot be moved'),
  );
  const counts = await db.query('select (select count(*)::int from public.accounts where organization_id=$1) accounts, (select count(*)::int from public.deals where organization_id=$1 and lead_id=$2) deals', [org, leadId]);
  assert.deepEqual(counts.rows[0], { accounts: 1, deals: 1 });
});

test('deal links cannot cross organizations', async () => {
  const orgA = await create(A, 'Deal Link A');
  const orgB = await create(B, 'Deal Link B');
  const { rows: accountRows } = await as(B, 'select public.account_create($1,$2) id', [orgB, 'Private Account']);
  const { rows: leadRows } = await as(B, "select public.crm_create_lead($1,'Private Lead',null,null,'website',null,null,null) id", [orgB]);

  await rejects(as(A,
    "select public.deal_create($1,'Cross-org account link',0,'INR','Qualification',null,$2,null,null)",
    [orgA, accountRows[0].id],
  ), '23503');
  await rejects(as(A,
    "select public.deal_create($1,'Cross-org lead link',0,'INR','Qualification',null,null,null,$2)",
    [orgA, leadRows[0].id],
  ), 'P0002');
});

test('accounts can be updated with audit history by their creator, but not another employee', async () => {
  // Reuse an existing fixture workspace so this test does not consume the owner's workspace quota.
  const org = (await as(A, "select id from public.organizations where name='Stage Guard'")).rows[0].id;
  const { rows } = await as(A, 'select public.account_create($1,$2,$3,$4,$5,$6) id', [org, 'Old Company', 'Retail', 'old.example', '111', 'Old notes']);
  const accountId = rows[0].id;
  await db.query("insert into public.organization_members (organization_id,user_id,role) values ($1,$2,'employee')", [org, B]);

  await rejects(as(B, 'select public.account_update($1,$2,$3,$4,$5,$6,$7)', [org, accountId, 'Hidden Edit', null, null, null, null]), '42501');
  await rejects(as(A, 'select public.account_update($1,$2,$3,$4,$5,$6,$7)', [org, accountId, 'x'.repeat(121), null, null, null, null]), '22023');
  await as(A, 'select public.account_update($1,$2,$3,$4,$5,$6,$7)', [org, accountId, 'Updated Company', 'Technology', 'https://updated.example', '222', 'New account notes']);

  const updated = await db.query('select name, industry, website, phone, notes from public.accounts where id=$1', [accountId]);
  assert.deepEqual(updated.rows[0], { name: 'Updated Company', industry: 'Technology', website: 'https://updated.example', phone: '222', notes: 'New account notes' });
  const events = await db.query("select payload from public.audit_events where organization_id=$1 and event_name='account.updated'", [org]);
  assert.equal(events.rows.length, 1);
  assert.deepEqual(events.rows[0].payload.fields.sort(), ['industry', 'name', 'notes', 'phone', 'website']);
});

test('deal details can be updated by their creator, with tenant checks and one audit event', async () => {
  const org = (await as(A, "select id from public.organizations where name='Stage Guard'")).rows[0].id;
  const accountId = (await as(A, 'select public.account_create($1,$2) id', [org, 'Deal Account'])).rows[0].id;
  const dealId = (await as(A,
    "select public.deal_create($1,'Initial deal',1000,'INR','Qualification',null,$2,null,null) id",
    [org, accountId],
  )).rows[0].id;
  await db.query("insert into public.organization_members (organization_id,user_id,role) values ($1,$2,'employee') on conflict do nothing", [org, B]);

  await rejects(as(B, 'select public.deal_update($1,$2,$3,$4,$5,$6,$7)', [org, dealId, 'Forbidden edit', 1, 'INR', null, accountId]), '42501');
  await rejects(as(A, 'select public.deal_update($1,$2,$3,$4,$5,$6,$7)', [org, dealId, 'x'.repeat(141), 1, 'INR', null, accountId]), '22023');
  await rejects(as(A, 'select public.deal_update($1,$2,$3,$4,$5,$6,$7)', [org, dealId, 'Bad amount', -1, 'INR', null, accountId]), '22023');
  await rejects(as(A, 'select public.deal_update($1,$2,$3,$4,$5,$6,$7)', [org, dealId, 'Bad currency', 1, 'INR1', null, accountId]), '22023');
  await rejects(as(A, 'select public.deal_update($1,$2,$3,$4,$5,$6,$7)', [org, dealId, 'Bad account', 1, 'INR', null, 'ffffffff-ffff-4fff-8fff-ffffffffffff']), '22023');

  await as(A, 'select public.deal_update($1,$2,$3,$4,$5,$6,$7)', [org, dealId, 'Updated deal', 4500.25, 'USD', '2027-02-15', accountId]);
  const updated = await db.query('select title, amount, currency, expected_close_date, account_id from public.deals where id=$1', [dealId]);
  assert.deepEqual({ title: updated.rows[0].title, amount: updated.rows[0].amount, currency: updated.rows[0].currency, account_id: updated.rows[0].account_id }, { title: 'Updated deal', amount: '4500.25', currency: 'USD', account_id: accountId });
  assert.equal(updated.rows[0].expected_close_date.toISOString().slice(0, 10), '2027-02-15');
  await as(A, 'select public.deal_update($1,$2,$3,$4,$5,$6,$7)', [org, dealId, 'Updated deal', 4500.25, 'USD', '2027-02-15', accountId]);
  const events = await db.query("select payload from public.audit_events where organization_id=$1 and event_name='deal.updated' and payload->>'deal_id'=$2", [org, dealId]);
  assert.equal(events.rows.length, 1);
  assert.deepEqual(events.rows[0].payload.fields.sort(), ['amount', 'currency', 'expected_close_date', 'title']);
});

test('a lost deal requires a reason and reopening clears it', async () => {
  const org = await create(A, 'Deal Close Outcome');
  const { rows } = await as(A, "select public.deal_create($1,'Outcome deal',1500,'INR','Proposal',null,null,null,null) id", [org]);
  const dealId = rows[0].id;
  const change = (stage, reason = null) => as(A, 'select public.deal_set_stage($1,$2,$3,$4)', [org, dealId, stage, reason]);

  await rejects(change('Closed Lost'), '22023');
  await change('Closed Lost', 'Selected another vendor');
  const lost = await db.query('select stage, win_probability, lost_reason from public.deals where id=$1', [dealId]);
  assert.deepEqual(lost.rows[0], { stage: 'Closed Lost', win_probability: 0, lost_reason: 'Selected another vendor' });

  await change('Closed Lost', 'Selected another vendor'); // idempotent retry does not duplicate the audit entry
  assert.equal((await db.query("select count(*)::int n from public.audit_events where organization_id=$1 and event_name='deal.stage_changed' and payload->>'deal_id'=$2", [org, dealId])).rows[0].n, 1);
  await change('Negotiation');
  const reopened = await db.query('select stage, win_probability, lost_reason from public.deals where id=$1', [dealId]);
  assert.deepEqual(reopened.rows[0], { stage: 'Negotiation', win_probability: 80, lost_reason: null });
});

test('anon has no table privileges and cannot call create_workspace', async () => {
  await rejects(as(null, 'select * from public.organizations'), '42501');
  await rejects(as(null, `select public.create_workspace('Nope',null,null,'{"schemaVersion":1}')`), '42501');
  await rejects(as(null, 'select public.is_org_member(gen_random_uuid())'), '42501');
});

test('create_workspace: owner comes from auth.uid(), config stored, audit written', async () => {
  const org = await create(A, '  Alpha  ');
  const m = await as(A, 'select role from public.organization_members where organization_id=$1 and user_id=$2', [org, A]);
  assert.equal(m.rows[0].role, 'owner');
  const c = await as(A, `select status, definition from public.workspace_configuration_versions where organization_id=$1`, [org]);
  assert.equal(c.rows[0].status, 'published'); assert.equal(c.rows[0].definition.businessName, 'Alpha'); // trimmed, taken from validated name
  assert.equal((await as(A, 'select 1 from public.audit_events where organization_id=$1', [org])).rows.length, 1);
});

test('create_workspace rejects bad input and unauthenticated callers', async () => {
  const call = (n, d, preset, definition) => as(A, 'select public.create_workspace($1,$2,$3,$4::jsonb)', [n, d, preset, JSON.stringify(definition)]);
  await rejects(call('x', null, null, def('x')), '22023');
  await rejects(call('Valid', null, null, { ...def(), schemaVersion: 2 }), '22023');
  await rejects(call('Valid', null, null, []), '22023');
  await rejects(call('Valid', null, null, { ...def(), pad: 'x'.repeat(200001) }), '22023');
  await rejects(call('Valid', null, 'Bad Preset!', def()), '22023');
  await rejects(call('Valid', 'x'.repeat(1001), null, def()), '22023');
  await rejects(call('Valid', null, null, { ...def(), modules: [] }), '22023'); // core modules required
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','',false)`);
  await rejects(db.query(`select public.create_workspace('Valid',null,null,$1::jsonb)`, [JSON.stringify(def())]), '28000');
  await db.exec('reset role');
});

test('definition cannot lie about its own name, preset or description (and the legacy industry field is dropped)', async () => {
  const org = await create(B, 'Real Name', null, { ...def('Spoof'), industryTemplate: 'clinic', preset: 'lie', description: 'lie' });
  const r = await as(B, 'select definition from public.workspace_configuration_versions where organization_id=$1', [org]);
  assert.equal(r.rows[0].definition.businessName, 'Real Name');
  assert.equal(r.rows[0].definition.industryTemplate, undefined); assert.equal(r.rows[0].definition.preset, undefined); assert.equal(r.rows[0].definition.description, undefined);
});

test('organization limit per owner is enforced', async () => {
  for (let i = 0; i < 4; i++) await create(C, `C org ${i}`); // 4 + 1 below = 5
  await create(C, 'C org 5');
  await rejects(create(C, 'C org 6'), '54000');
});

test('tenant isolation: A cannot read or modify B', async () => {
  const orgA = (await as(A, `select id from public.organizations where name='Alpha'`)).rows[0].id;
  const orgB = (await as(B, `select id from public.organizations where name='Real Name'`)).rows[0].id;
  // reads
  assert.equal((await as(A, 'select 1 from public.organizations where id=$1', [orgB])).rows.length, 0);
  assert.equal((await as(A, 'select 1 from public.organization_members where organization_id=$1', [orgB])).rows.length, 0);
  assert.equal((await as(A, 'select 1 from public.workspace_configuration_versions where organization_id=$1', [orgB])).rows.length, 0);
  assert.equal((await as(A, 'select 1 from public.audit_events where organization_id=$1', [orgB])).rows.length, 0);
  assert.equal((await as(A, 'select public.is_org_member($1) m', [orgB])).rows[0].m, false);
  // writes: no INSERT/UPDATE/DELETE privilege at all for clients (even on their own org)
  await rejects(as(A, 'insert into public.organization_members values ($1,$2,$3)', [orgB, A, 'owner']), '42501');
  await rejects(as(A, 'insert into public.organization_members values ($1,$2,$3)', [orgA, B, 'owner']), '42501');
  await rejects(as(A, `update public.organizations set name='pwned' where id=$1`, [orgB]), '42501');
  await rejects(as(A, `update public.organization_members set role='owner' where organization_id=$1`, [orgA]), '42501');
  await rejects(as(A, 'delete from public.organization_members where organization_id=$1', [orgB]), '42501');
  await rejects(as(A, `update public.workspace_configuration_versions set definition='{"schemaVersion":1}' where organization_id=$1`, [orgA]), '42501');
  await rejects(as(A, `insert into public.audit_events (organization_id, event_name) values ($1,'forged')`, [orgA]), '42501');
  // and B's data is unchanged
  assert.equal((await as(B, 'select name from public.organizations where id=$1', [orgB])).rows[0].name, 'Real Name');
});

test('RLS alone (privileges restored) still isolates tenants and blocks writes', async () => {
  // Defense in depth: re-grant table privileges temporarily; RLS with no write policies must still deny.
  await db.exec('grant insert, update, delete on public.organizations, public.organization_members to authenticated');
  try {
    const orgB = (await as(B, `select id from public.organizations where name='Real Name'`)).rows[0].id;
    assert.equal((await as(A, `update public.organizations set name='pwned' where id=$1 returning id`, [orgB])).rows.length, 0);
    await rejects(as(A, 'insert into public.organization_members values ($1,$2,$3)', [orgB, A, 'owner']), '42501');
    assert.equal((await as(A, 'delete from public.organization_members where organization_id=$1 returning 1', [orgB])).rows.length, 0);
  } finally { await db.exec('revoke insert, update, delete on public.organizations, public.organization_members from authenticated'); }
});

test('published configs and audit events are immutable, even for service_role', async () => {
  const org = (await as(A, `select id from public.organizations where name='Alpha'`)).rows[0].id;
  await db.exec('set role service_role');
  try {
    await rejects(db.query(`update public.workspace_configuration_versions set definition='{"schemaVersion":1}' where organization_id=$1`, [org]), '42501');
    await rejects(db.query('delete from public.workspace_configuration_versions where organization_id=$1', [org]), '42501');
    await rejects(db.query(`update public.audit_events set event_name='x' where organization_id=$1`, [org]), '42501');
    await rejects(db.query('delete from public.audit_events where organization_id=$1', [org]), '42501');
    await db.query(`update public.workspace_configuration_versions set status='archived' where organization_id=$1`, [org]); // archiving is allowed
    await db.query('delete from public.organizations where id=$1', [org]); // cascade cleanup still works
  } finally { await db.exec('reset role'); }
  assert.equal((await db.query('select 1 from public.audit_events where organization_id=$1', [org])).rows.length, 0);
});

test('a blueprint move that stays in its stage can be saved, turned on and run, with its note, history and a fresh time limit', async () => {
  const org = await create(A, 'Stay Org'), bp = { states: ['a', 'b'], transitions: [{ id: 'stay', name: 'Still thinking', from: 'a', to: 'a', during: { require_note: true }, after: { create_task: { title: 'Ask again', due_in_days: 2 } } }, { id: 'on', name: 'On', from: 'a', to: 'b' }], slas: [{ state: 'a', hours: 4 }] };
  const id = (await as(A, 'select public.blueprint_save_draft($1,null,$2,$3,$4,$5::jsonb) id', [org, 'Stay', 'leads', 'stage', JSON.stringify(bp)])).rows[0].id; await as(A, 'select public.blueprint_publish($1,$2,true)', [org, id]);
  const lead = (await as(A, "select public.crm_create_lead($1, 'Thinker', null, null, 'website', null, 'a', null) id", [org])).rows[0].id, run = (who, input) => as(who, 'select public.blueprint_execute_transition($1,$2,$3,$4,$5::jsonb) r', [org, id, lead, 'stay', JSON.stringify(input)]);
  await rejects(run(A, {}), '22023'); await rejects(run(B, { note: 'x' }));
  await run(A, { note: 'Wants a week' }); await run(A, { note: 'Another week' });
  const { rows: [r] } = await db.query(`select (select stage from public.leads where id=$1) stage, (select count(*)::int from public.lead_activities where lead_id=$1 and kind='stage_changed' and meta->>'from'='a' and meta->>'to'='a' and meta->>'transition_name'='Still thinking') history,
    (select count(*)::int from public.tasks where lead_id=$1) tasks, (select count(*)::int from public.blueprint_sla_timers where record_id=$1 and status='pending') timers`, [lead]);
  assert.deepEqual(r, { stage: 'a', history: 2, tasks: 2, timers: 1 });
  await rejects(as(A, 'select public.blueprint_save_draft($1,null,$2,$3,$4,$5::jsonb)', [org, 'Bad', 'leads', 'stage', JSON.stringify({ states: ['a', 'b'], transitions: [{ id: 'x', name: 'X', from: 'a', to: 'c' }] })]), '22023');
  await rejects(as(A, 'select public.blueprint_validate($1::jsonb)', [JSON.stringify(bp)]), '42501');
});
