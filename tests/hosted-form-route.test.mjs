// Hosted lead form route logic (pure; fake fetch for Cloudflare Turnstile and a fake database call). No network, no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleHostedSubmission, clientKey, verifyTurnstile, PUBLIC_FIELDS } from '../src/lib/integrations/hosted-form.ts';

const ORIGIN = 'https://crm.example', PID = 'abcd1234efgh5678', SID = 'a'.repeat(32), GW = 'g'.repeat(48), TS = 'turnstile-secret';
const body = (o = {}) => ({ name: 'Asha', email: 'asha@example.com', phone: '+919845012345', message: 'Hi', cf_token: 'tok', submission_id: SID, company_website: '', ...o });
const req = (b, { origin = ORIGIN, type = 'application/json', headers = {}, raw } = {}) => new Request(`${ORIGIN}/api/public/forms/${PID}`, { method: 'POST', headers: { ...(origin ? { origin } : {}), 'content-type': type, ...headers }, body: raw ?? JSON.stringify(b) });
function setup({ human = true, cfDown = false, rpcResult = { status: 'created', lead_id: 'LEAD-SECRET-ID' }, rpcError = null, cfg = {} } = {}) {
  const calls = { cf: [], rpc: [] };
  const fetchFn = async (url, init) => { calls.cf.push({ url: String(url), body: String(init.body) }); if (cfDown) throw new Error('down'); return new Response(JSON.stringify({ success: human }), { status: 200 }); };
  const rpc = async a => { calls.rpc.push(a); return { data: rpcResult, error: rpcError }; };
  return { calls, deps: { siteOrigin: ORIGIN, turnstileSecret: TS, gatewaySecret: GW, fetchFn, rpc, ...cfg } };
}
const run = async (b, o, s = setup()) => { const r = await handleHostedSubmission(req(b, o), PID, s.deps); return { status: r.status, json: await r.json(), calls: s.calls, headers: r.headers }; };

test('fails closed when anything the gate depends on is not configured', async () => {
  for (const k of ['siteOrigin', 'turnstileSecret', 'gatewaySecret']) { const r = await run(body(), {}, setup({ cfg: { [k]: undefined } })); assert.equal(r.status, 503, k); assert.equal(r.calls.rpc.length, 0); }
  assert.equal((await run(body(), {}, setup({ cfg: { siteOrigin: 'not a url' } }))).status, 503);
});

test('only this app may post: wrong, foreign or missing Origin is refused before anything else happens', async () => {
  for (const origin of ['https://evil.example', 'http://crm.example', 'https://crm.example.evil.com', 'null', null]) { const r = await run(body(), { origin }); assert.equal(r.status, 403, String(origin)); assert.equal(r.calls.cf.length, 0); assert.equal(r.calls.rpc.length, 0); }
});

test('malformed requests are refused without touching Cloudflare or the database', async () => {
  const cases = [[{ type: 'text/plain' }, 415], [{ type: 'application/x-www-form-urlencoded', raw: 'a=b' }, 415], [{ raw: '{not json' }, 400], [{ raw: '[1,2]' }, 400], [{ raw: 'null' }, 400], [{ raw: JSON.stringify({ ...body(), message: 'x'.repeat(9000) }) }, 413]];
  for (const [o, status] of cases) { const r = await run(null, o); assert.equal(r.status, status, JSON.stringify(o).slice(0, 40)); assert.equal(r.calls.cf.length + r.calls.rpc.length, 0); }
  const s = setup(); assert.equal((await handleHostedSubmission(req(body()), 'BAD ID!', s.deps)).status, 404); assert.equal(s.calls.rpc.length, 0);
});

test('honeypot: a bot that fills the hidden field is told "ok" and nothing is stored or even sent to Cloudflare', async () => {
  const r = await run(body({ company_website: 'http://spam.example' })); assert.equal(r.status, 200); assert.deepEqual(r.json, { ok: true }); assert.equal(r.calls.cf.length + r.calls.rpc.length, 0);
});

test('the Turnstile check is mandatory and verified server-side with the secret', async () => {
  for (const b of [body({ cf_token: '' }), body({ cf_token: undefined }), body({ cf_token: 5 }), body({ cf_token: 'x'.repeat(2049) })]) { const r = await run(b); assert.equal(r.status, 400); assert.equal(r.calls.rpc.length, 0); }
  const bad = await run(body(), {}, setup({ human: false })); assert.equal(bad.status, 400); assert.equal(bad.json.code, 'captcha'); assert.equal(bad.calls.rpc.length, 0, 'a failed challenge never reaches the database');
  const down = await run(body(), {}, setup({ cfDown: true })); assert.equal(down.status, 503); assert.equal(down.calls.rpc.length, 0, 'if Cloudflare cannot be reached we do NOT let the submission through');
  const ok = await run(body({ cf_token: 'tok-123' })); const sent = new URLSearchParams(ok.calls.cf[0].body);
  assert.equal(ok.calls.cf[0].url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify'); assert.equal(sent.get('secret'), TS); assert.equal(sent.get('response'), 'tok-123');
});

test('submission id must be well formed (it is the duplicate guard)', async () => {
  for (const sid of ['', 'short', 'has spaces in it 123456789', 'x'.repeat(65), 5, undefined]) { const r = await run(body({ submission_id: sid })); assert.equal(r.status, 400, String(sid)); assert.equal(r.calls.rpc.length, 0); }
});

test('success: the database gets the gateway secret, ONLY whitelisted fields, the submission id and a keyed hash of the visitor - and the lead id is never returned', async () => {
  const s = setup(); const r = await run(body({ role: 'owner', organization_id: 'x', __proto__x: 1, is_admin: true, utm_source: 'google', page_url: 'https://acme.example/contact' }), { headers: { 'x-real-ip': '203.0.113.7', 'user-agent': 'UA/1' } }, s);
  assert.equal(r.status, 200); assert.deepEqual(r.json, { ok: true }); assert.ok(!JSON.stringify(r.json).includes('LEAD-SECRET'));
  const [c] = s.calls.rpc; assert.equal(c.p_public_id, PID); assert.equal(c.p_gateway_secret, GW); assert.equal(c.p_idem, SID);
  assert.deepEqual(Object.keys(c.p_payload).sort(), ['email', 'message', 'name', 'page_url', 'phone', 'utm_source']); for (const k of Object.keys(c.p_payload)) assert.ok(PUBLIC_FIELDS.includes(k));
  assert.match(c.p_client_key, /^[0-9a-f]{64}$/); assert.ok(!JSON.stringify(c).includes('203.0.113.7'), 'the address itself is never passed on');
  assert.deepEqual(c.p_meta, { user_agent: 'UA/1', page_url: 'https://acme.example/contact' });
});

test('non-string field values are dropped, long ones are cut', async () => {
  const s = setup(); await run(body({ name: { a: 1 }, email: ['x'], phone: 5, message: 'y'.repeat(7000) }), undefined, s);
  assert.deepEqual(Object.keys(s.calls.rpc[0]?.p_payload ?? { never: 1 }).sort(), ['message']); assert.ok(s.calls.rpc[0].p_payload.message.length <= 2000);
});

test('database outcomes map to safe public answers', async () => {
  const m = async (rpcResult, rpcError = null) => run(body(), {}, setup({ rpcResult, rpcError }));
  assert.equal((await m({ status: 'duplicate', lead_id: 'L' })).status, 200);
  const rej = await m({ status: 'rejected', reason: 'A valid phone number or email address is required to create a lead.' }); assert.equal(rej.status, 422); assert.match(rej.json.error, /phone number or email/);
  const rl = await m({ status: 'rate_limited', reason: 'Too many submissions from this device.' }); assert.equal(rl.status, 429); assert.equal(rl.headers.get('retry-after'), '60');
  assert.equal((await m({ status: 'unavailable' })).status, 404);
  const un = await m({ status: 'unauthorized' }); assert.equal(un.status, 503); assert.ok(!/gateway|secret/i.test(JSON.stringify(un.json)), 'operator problems are not described to the public');
  assert.equal((await m(null, { message: 'connection refused to db.internal:5432' })).status, 503);
  assert.ok(!JSON.stringify((await m(null, { message: 'connection refused to db.internal:5432' })).json).includes('db.internal'));
  assert.equal((await m({ status: 'something-new' })).status, 503); assert.equal((await m(null)).status, 503);
});

test('visitor key: stable per address, different across addresses and secrets, never contains the address', () => {
  const r = ip => new Request(ORIGIN, { headers: { 'x-real-ip': ip } });
  assert.equal(clientKey(r('1.1.1.1'), GW), clientKey(r('1.1.1.1'), GW)); assert.notEqual(clientKey(r('1.1.1.1'), GW), clientKey(r('1.1.1.2'), GW)); assert.notEqual(clientKey(r('1.1.1.1'), GW), clientKey(r('1.1.1.1'), 'h'.repeat(48)));
  assert.ok(!clientKey(r('1.1.1.1'), GW).includes('1.1.1.1')); assert.match(clientKey(new Request(ORIGIN), GW), /^[0-9a-f]{64}$/);
  assert.equal(clientKey(new Request(ORIGIN, { headers: { 'x-forwarded-for': '9.9.9.9, 10.0.0.1' } }), GW), clientKey(r('9.9.9.9'), GW));
});

test('verifyTurnstile: only success:true passes; errors and bad answers are not a pass', async () => {
  const f = (status, b) => async () => new Response(JSON.stringify(b), { status });
  assert.equal(await verifyTurnstile('t', 's', f(200, { success: true })), true); assert.equal(await verifyTurnstile('t', 's', f(200, { success: false })), false);
  assert.equal(await verifyTurnstile('t', 's', f(200, { success: 'true' })), false); assert.equal(await verifyTurnstile('t', 's', f(200, {})), false);
  assert.equal(await verifyTurnstile('t', 's', f(500, { success: true })), null); assert.equal(await verifyTurnstile('t', 's', async () => new Response('not json', { status: 200 })), null);
});
