// A lead's extra details and a business's own lead fields (migration 0061): the pure rules, then real PostgreSQL (PGlite) with every migration. auth.uid() is a shim, not Supabase.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { saveLeadField } from '../src/lib/crm/service.ts';
import { fieldSetFor, LEAD_FIELD_SETS, missingFields, parseOwnFields, readOwnValues, validateLeadDetails, validateNewLeadExtras, validateOwnFields } from '../src/lib/crm/lead-details.ts';

test('standard details: tidied, checked, and only what the form sent is touched', () => {
  assert.deepEqual(validateLeadDetails({ company: '  Acme ', mobile: '+91 (98765) 11-222', secondaryEmail: ' Alt@Acme.COM ', employeesCount: '1,250', annualRevenue: '15,00,000.50', rating: 'Hot', emailOptOutPresent: '1', emailOptOut: 'on', city: '' }).value,
    { company: 'Acme', mobile: '+919876511222', secondaryEmail: 'alt@acme.com', employeesCount: 1250, annualRevenue: '1500000.50', rating: 'Hot', emailOptOut: true, city: null });
  assert.deepEqual(validateLeadDetails({ fullName: 'x' }).value, {}); assert.equal(validateLeadDetails({ emailOptOutPresent: '1' }).value.emailOptOut, false);
  for (const bad of [{ mobile: '12' }, { secondaryEmail: 'nope' }, { employeesCount: '-5' }, { annualRevenue: 'abc' }, { rating: 'Lava' }, { company: 'x'.repeat(151) }]) assert.equal(validateLeadDetails(bad).ok, false, JSON.stringify(bad));
  assert.deepEqual(validateNewLeadExtras({ nextFollowUp: '2030-02-01', utmAdSet: ' Set 1 ', utmSource: '' }).value, { followUp: '2030-02-01', utm: { utm_adset: 'Set 1' } });
  assert.deepEqual(validateNewLeadExtras({}).value, { followUp: null, utm: null }); assert.equal(validateNewLeadExtras({ nextFollowUp: '2030-02-31' }).ok, false);
});
const CLINIC_LEAD_FIELDS = LEAD_FIELD_SETS[0].fields;
const F = [{ key: 'paid', label: 'Paid', kind: 'currency', section: 'lead' }, { key: 'visit', label: 'Visit', kind: 'datetime', section: 'lead' }, { key: 'plus', label: 'Plus', kind: 'yes_no', section: 'lead' }, { key: 'goal', label: 'Goal', kind: 'choice', section: 'lead', options: ['Lose weight', 'Skin'] }, { key: 'why', label: 'Why', kind: 'long_text', section: 'description' }, { key: 'old', label: 'Old', kind: 'text', section: 'lead', archived: true }];
test('own fields: form values are typed, hidden fields are left out, and a form without them changes nothing', () => {
  assert.deepEqual(readOwnValues({ ownFieldsPresent: '1', f_paid: '1,200.50', f_visit: '2030-01-02T10:30', f_plus: 'on', f_goal: 'Skin', f_why: '', f_old: 'x' }, F).value, { paid: 1200.5, visit: '2030-01-02T10:30', plus: true, goal: 'Skin', why: null });
  assert.equal(readOwnValues({ f_paid: '1' }, F).value, null);
  for (const bad of [{ f_paid: '1.234' }, { f_paid: 'x' }, { f_visit: '2030-02-31T10:00' }, { f_visit: '2030-01-01T25:00' }, { f_why: 'x'.repeat(2001) }]) assert.equal(readOwnValues({ ownFieldsPresent: '1', ...bad }, F).ok, false, JSON.stringify(bad));
  assert.equal(readOwnValues({ ownFieldsPresent: '1' }, [{ ...F[0], required: true }]).ok, false);
});
test('own fields: new ones get a key, names are unique, and the clinic set is valid and offered once', () => {
  const r = validateOwnFields([{ key: 'paid', label: 'Paid', kind: 'currency', section: 'lead' }, { key: '', label: ' Client  goals ', kind: 'choice', section: 'lead', options: [' A ', 'A', ''] }, { key: '', label: 'Paid!', kind: 'text', section: 'lead' }]);
  assert.deepEqual(r.value.map(f => [f.key, f.label]), [['paid', 'Paid'], ['client_goals', 'Client goals'], ['paid_2', 'Paid!']]); assert.deepEqual(r.value[1].options, ['A']);
  assert.equal(validateOwnFields([{ label: 'A', kind: 'text', section: 'lead' }, { label: 'a', kind: 'text', section: 'lead' }]).ok, false); assert.equal(validateOwnFields([{ label: 'A', kind: 'phone', section: 'lead' }]).ok, false); assert.equal(validateOwnFields([{ label: 'A', kind: 'choice', section: 'lead', options: [], required: true }]).ok, false);
  const clinic = validateOwnFields(CLINIC_LEAD_FIELDS); assert.ok(clinic.ok, clinic.error); assert.equal(new Set(clinic.value.map(f => f.key)).size, CLINIC_LEAD_FIELDS.length); assert.equal(missingFields(LEAD_FIELD_SETS[0], clinic.value).length, 0);
  assert.deepEqual(parseOwnFields('x'), []); assert.equal(parseOwnFields([{ key: 'a' }, F[0]]).length, 1);
});

test('a new business gets the ready-made fields only when its own words fit', () => {
  for (const yes of ['I run a skin clinic in Pune', 'Smile Dental', 'main doctor hoon', 'मेरा क्लिनिक है', 'Two CLINICS, one hospital']) assert.equal(fieldSetFor(yes)?.key, 'clinic', yes);
  for (const no of ['', 'We buy scrap metal', 'Hair salon with skin care', 'Legal consultation for companies', 'Accidental damage repairs']) assert.equal(fieldSetFor(no), undefined, no);
});

const dir = new URL('../supabase/migrations/', import.meta.url), db = new PGlite({ extensions: { pgcrypto, btree_gist } });
const id = n => `00000000-0000-0000-0000-0000000000${n}`, [OWN, OTHER, MGR, EMP, EMP2] = ['a1', 'b2', 'c3', 'd4', 'e5'].map(id);
async function as(user, sql, params = []) { await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false)`); try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); } }
const J = v => (v === null || v === undefined ? null : JSON.stringify(v));
const save = async (u, lead, core, details = {}, custom = null, due = null, utm = null, org = ORG) => (await as(u, 'select public.crm_save_lead($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7::jsonb) id', [org, lead, J(core), J(details), J(custom), due, J(utm)]))[0].id;
const setFields = (u, f, org = ORG) => as(u, 'select public.lead_fields_save($1,$2::jsonb)', [org, J(f)]);
const row = (u, lead) => as(u, 'select * from public.crm_lead_list where id=$1', [lead]).then(r => r[0]); const own = lead => db.query('select custom from public.leads where id=$1', [lead]).then(r => r.rows[0].custom);
const no = (p, code) => assert.rejects(p, e => e.code === code || (console.error(e.code, e.message), false));
let ORG, ORG2;
before(async () => {
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$; grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated; grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    insert into auth.users values ${[[OWN, 'own'], [OTHER, 'oth'], [MGR, 'mgr'], [EMP, 'emp'], [EMP2, 'emp2']].map(([i, n]) => `('${i}','${n}@x.test')`).join(',')};`);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const def = J({ schemaVersion: 1, businessName: 'Org', modules: [{ key: 'overview', label: 'Overview', status: 'active' }, { key: 'leads', label: 'Leads', status: 'active' }], objects: [], pipeline: { stages: ['New', 'Won'] } });
  [ORG, ORG2] = [(await as(OWN, 'select public.create_workspace($1,null,null,$2::jsonb) id', ['Org One', def]))[0].id, (await as(OTHER, 'select public.create_workspace($1,null,null,$2::jsonb) id', ['Org Two', def]))[0].id];
  for (const [e, r] of [['mgr', 'manager'], ['emp', 'employee'], ['emp2', 'employee']]) await as(OWN, 'select public.crm_add_member($1,$2,$3)', [ORG, `${e}@x.test`, r]);
});

test('[pglite] the ready-made clinic set saves, and only owners and admins of that business can change fields', async () => {
  await setFields(OTHER, CLINIC_LEAD_FIELDS, ORG2); await setFields(OTHER, [], ORG2); // as sign-up sends them
  await setFields(OWN, validateOwnFields(CLINIC_LEAD_FIELDS).value); assert.equal((await as(EMP, 'select fields from public.lead_form_fields'))[0].fields.length, CLINIC_LEAD_FIELDS.length);
  await no(setFields(MGR, F), '42501'); await no(setFields(OTHER, F), '42501'); assert.equal((await as(OTHER, 'select * from public.lead_form_fields where organization_id=$1', [ORG])).length, 0);
  await no(as(OWN, "update public.lead_form_fields set fields='[]'"), '42501'); await no(as(null, 'select * from public.lead_form_fields'), '42501');
  await no(setFields(OWN, [{ ...F[0], kind: 'phone' }]), '22023'); await no(setFields(OWN, [F[0], { ...F[1], label: 'paid' }]), '22023'); await no(setFields(OWN, [{ ...F[0], extra: 1 }]), '22023'); await no(setFields(OWN, [{ ...F[3], options: [], required: true }]), '22023');
  await setFields(OWN, F);
});
test('[pglite] creating a lead saves everything in one step, with a follow-up and where it came from', async () => {
  const due = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const lead = await save(OWN, null, { fullName: 'Asha Rao', phone: '+919800000001', source: 'phone', assignedTo: EMP }, { company: 'Acme', mobile: '+919800000009', secondaryEmail: 'b@x.test', employeesCount: 12, annualRevenue: '1500.50', rating: 'Hot', city: 'Pune', title: null }, { paid: 1200.5, visit: '2030-01-02T10:30', plus: true, goal: 'Skin', why: 'Long' }, due, { utm_adset: 'Set 1', utm_campaign: 'Offer' });
  const r = await row(EMP, lead); assert.deepEqual([r.company, r.mobile, r.secondary_email, r.employees_count, Number(r.annual_revenue), r.rating, r.city, r.utm_campaign, r.open_tasks, r.created_by], ['Acme', '+919800000009', 'b@x.test', 12, 1500.5, 'Hot', 'Pune', 'Offer', 1, OWN]);
  assert.deepEqual(await own(lead), { paid: 1200.5, visit: '2030-01-02T10:30', plus: true, goal: 'Skin', why: 'Long' });
  const n = async () => (await db.query('select (select count(*) from public.leads)::int l, (select count(*) from public.contacts)::int c')).rows[0], was = await n();
  for (const [d, c] of [[{ rating: 'Lava' }, null], [{}, { goal: 'Nope' }], [{}, { visit: 'tomorrow' }], [{}, { visit: '2030-02-31T10:00' }], [{}, { unknown: 1 }], [{}, { old: 'x' }], [{ annualRevenue: '-1' }, null]]) await no(save(OWN, null, { fullName: 'Bad', phone: '+919800000077' }, d, c), '22023');
  assert.deepEqual(await n(), was, 'a refused lead leaves nothing behind');
});
test('[pglite] changing a lead touches only what is sent, is written down, and follows who may see it', async () => {
  const lead = await save(OWN, null, { fullName: 'Ben', phone: '+919800000002', assignedTo: EMP }, { company: 'Old', city: 'Pune', mobile: '+919800000022' }, { paid: 5, goal: 'Skin' });
  await save(EMP, lead, { fullName: 'Ben', phone: '+919800000002' }, { company: 'New' }, { paid: null }); let r = await row(OWN, lead); assert.deepEqual([r.company, r.city, r.mobile, r.updated_by], ['New', 'Pune', '+919800000022', EMP]); assert.deepEqual(await own(lead), { goal: 'Skin' });
  assert.deepEqual((await as(OWN, "select meta from public.lead_activities where lead_id=$1 and kind='updated' order by created_at desc limit 1", [lead]))[0].meta.fields.sort(), ['Paid', 'company', 'source'].filter(x => x !== 'source').sort());
  await no(save(EMP2, lead, { fullName: 'Ben' }, { company: 'Stolen' }), 'P0002'); await no(save(OTHER, lead, { fullName: 'Ben' }, { company: 'Stolen' }, null, null, null, ORG2), 'P0002');
  await no(as(EMP, "select public.lead_details_apply($1,$2,'{}','{}',false)", [ORG, lead]), '42501'); await no(as(EMP, 'select secondary_email from public.contacts'), '42501');
});
test('[pglite] a new lead for someone already known fills gaps and never overwrites their mobile', async () => {
  await save(OWN, null, { fullName: 'Cy', phone: '+919800000003' }, { mobile: '+919800000033' }); const again = await save(OWN, null, { fullName: 'Cy', phone: '+919800000003' }, { mobile: '+919800000044', secondaryEmail: 'cy@x.test' });
  const r = await row(OWN, again); assert.deepEqual([r.mobile, r.secondary_email], ['+919800000033', 'cy@x.test']);
});
test('[pglite] a field that leads use can be hidden or reworded but not removed or turned into something else', async () => {
  const less = F.filter(f => f.key !== 'goal'); await no(setFields(OWN, less), '22023'); await no(setFields(OWN, F.map(f => f.key === 'goal' ? { ...f, kind: 'number', options: undefined } : f)), '22023');
  await setFields(OWN, F.map(f => f.key === 'goal' ? { ...f, label: 'Main goal', kind: 'text', options: undefined } : f)); await setFields(OWN, F.map(f => f.key === 'goal' ? { ...f, archived: true } : f)); await setFields(OWN, F.filter(f => f.key !== 'old')); await setFields(OWN, F);
});
test('[pglite] cloning copies the details and tags to a new lead in the first stage, without the own fields', async () => {
  const lead = await save(OWN, null, { fullName: 'Dee', phone: '+919800000004', stage: 'Won', assignedTo: EMP }, { company: 'Acme', rating: 'Warm' }, { paid: 9 }); const copy = (await as(EMP, 'select public.crm_clone_lead($1,$2) id', [ORG, lead]))[0].id;
  const r = await row(OWN, copy); assert.deepEqual([r.full_name, r.stage, r.company, r.rating, r.assigned_to], ['Dee', 'New', 'Acme', 'Warm', EMP]); assert.deepEqual(await own(copy), {});
  await no(as(EMP2, 'select public.crm_clone_lead($1,$2)', [ORG, lead]), 'P0002'); await no(as(OTHER, 'select public.crm_clone_lead($1,$2)', [ORG, lead]), '42501');
});
test('[pglite] a role that may add leads but not change them can fill in the whole form, and still cannot change a lead later', async () => {
  const [{ id: role }] = await as(OWN, "select public.role_save($1,null,'Adds only','employee',$2::jsonb,'{}'::jsonb,false) id", [ORG, J({ leads: { edit: false } })]); await as(OWN, 'select public.member_assign_role($1,$2,$3)', [ORG, EMP2, role]);
  const lead = await save(EMP2, null, { fullName: 'Eve', phone: '+919800000005', assignedTo: EMP2 }, { company: 'Acme', mobile: '+919800000055' }, { paid: 3 }); assert.deepEqual([(await row(OWN, lead)).company, (await row(OWN, lead)).mobile, (await own(lead)).paid], ['Acme', '+919800000055', 3]);
  await no(save(EMP2, lead, { fullName: 'Eve', phone: '+919800000005', source: 'other' }, { company: 'Other' }), '42501');
});
test('changing one value sends only that value and leaves the rest of the lead as it was', async () => {
  const LEAD = id('77'); const make = (hidden = false) => { const sent = []; const rows = { crm_lead_list: { full_name: 'Asha', phone: '+919800000001', email: null, source: 'phone', summary: 'Hi', contact_hidden: hidden }, lead_form_fields: { fields: [{ ...F[0], required: true }, ...F.slice(1)] } };
    const from = t => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: rows[t], error: null }) }; return q; };
    return { sent, ctx: { db: { from, rpc: async (fn, a) => { sent.push([fn, a.p_core, a.p_details, a.p_custom]); return { data: LEAD, error: null }; } }, organizationId: ORG, userId: OWN, role: 'owner', stages: ['New'] } }; };
  const core = { fullName: 'Asha', phone: '+919800000001', email: null, source: 'phone', summary: 'Hi' };
  for (const [name, value, want] of [['company', ' Acme ', [core, { company: 'Acme' }, null]], ['summary', 'New', [{ ...core, summary: 'New' }, {}, null]], ['emailOptOut', '', [core, { emailOptOut: false }, null]], ['f_goal', 'Skin', [core, {}, { goal: 'Skin' }]], ['f_plus', '', [core, {}, { plus: null }]]]) { const { sent, ctx } = make(); assert.deepEqual(await saveLeadField(ctx, LEAD, name, value), { ok: true, value: null }, name); assert.deepEqual(sent, [['crm_save_lead', ...want]], name); }
  for (const [name, value] of [['fullName', ''], ['mobile', '12'], ['f_paid', ''], ['f_old', 'x'], ['stage', 'Won'], ['constructor', 'x']]) { const { sent, ctx } = make(); assert.equal((await saveLeadField(ctx, LEAD, name, value)).ok, false, name); assert.equal(sent.length, 0, name); }
  const h = make(true); assert.equal((await saveLeadField(h.ctx, LEAD, 'phone', '+919800000002')).ok, false); assert.equal(h.sent.length, 0);
});
