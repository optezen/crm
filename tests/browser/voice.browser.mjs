// The voice setup screen with a stand-in for the browser's speech service: talking, language, pausing, failures, typing, and checking the plan. No sound is recorded and no AI is called.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url); const AXE = require.resolve('axe-core/axe.min.js'); const BASE = process.env.BASE_URL;
let browser; before(async () => { browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }); }); after(async () => { await browser?.close(); });
const SAID = 'Leads zyada tar Instagram aur Facebook ads se aate hain. Reception pe Priya aur Aman hain, dono ko baari baari lead jaani chahiye. Pehle consult book hota hai, phir hum package offer karte hain. Agar do din reply na aaye to WhatsApp bhejna hai. Counter pe creams aur serums bhi bechte hain.';
const PLAN = { businessName: 'Sample Studio', summary: 'A simple setup for enquiries and visits.', pipelineStages: ['New enquiry', 'Visit booked', 'Paid'], operations: { appointments: { enabled: true } }, customModules: [{ key: 'packages', label: 'Packages', fields: [{ key: 'name', label: 'Name', kind: 'text' }] }], blueprint: {}, automations: [], recommendedDashboards: [] };
const open = async (o = {}) => { const ctx = await browser.newContext({ viewport: o.viewport ?? { width: 1440, height: 900 } }); const page = await ctx.newPage();
  await page.addInitScript(({ slowMic, none }) => {
    globalThis.recs = []; globalThis.stopped = 0;
    globalThis.webkitSpeechRecognition = globalThis.SpeechRecognition = none ? undefined : class { start() { globalThis.recs.push(this); } stop() { setTimeout(() => this.onend?.(), 0); } abort() {} };
    navigator.mediaDevices.getUserMedia = async () => { if (slowMic) await new Promise(r => { globalThis.allowMic = r; }); const s = new AudioContext().createMediaStreamDestination().stream; for (const t of s.getTracks()) { const stop = t.stop.bind(t); t.stop = () => { globalThis.stopped++; stop(); }; } return s; };
  }, { slowMic: !!o.slowMic, none: !!o.none });
  await page.route('**/api/onboarding/live-extract', r => r.fulfill({ status: 503, json: {} })); await page.route('**/api/onboarding/ai-architect', r => r.fulfill({ json: { plan: PLAN, source: 'gemini' } }));
  await page.goto(`${BASE}/ux-fixtures/voice`); await page.waitForLoadState('networkidle').catch(() => {}); return { page, close: () => ctx.close() }; };
const say = (page, text) => page.evaluate(t => { const r = [{ transcript: t }]; r.isFinal = true; globalThis.recs.at(-1).onresult({ resultIndex: 0, results: [r] }); }, text);
const axe = async page => { await page.addScriptTag({ path: AXE }); const r = await page.evaluate(() => globalThis.axe.run(document, { resultTypes: ['violations'] })); return r.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).slice(0, 4).join(', ')}`); };
const looks = async (page, what) => { for (const theme of ['light', 'dark']) { await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(250); assert.deepEqual(await axe(page), [], `${what}, ${theme}`); }
  for (const width of [900, 390]) { await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(100); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what} fits ${width}px`); } assert.deepEqual(await axe(page), [], `${what}, phone`); };

test('[browser] voice: what is said is highlighted, fills the side panel, ticks the list and asks only for what is missing', async () => {
  const { page, close } = await open(); await page.getByRole('button', { name: 'Start speaking' }).click(); await page.getByText(/^Listening, 0:0/).waitFor(); await say(page, SAID);
  assert.ok(await page.locator('.vo-said mark').count() >= 4); const live = await page.getByRole('region', { name: 'What AI has understood' }).innerText(); assert.match(live, /Instagram/); assert.match(live, /Priya \+ Aman, turn by turn/); assert.match(live, /WhatsApp after 2 days/);
  assert.equal(await page.getByRole('button', { name: 'How you take payment (still needed)' }).count(), 1); assert.equal(await page.getByRole('button', { name: 'Follow-ups (heard)' }).count(), 1); assert.match(await page.locator('.vo-ask').innerText(), /payment kaise lete ho/);
  await looks(page, 'talking'); await close();
});
test('[browser] voice: changing the language while talking takes effect, and pausing turns the microphone off', async () => {
  const { page, close } = await open(); await page.getByRole('button', { name: 'Start speaking' }).click(); await page.waitForFunction(() => globalThis.recs.length === 1); assert.equal(await page.evaluate(() => globalThis.recs.at(-1).lang), 'en-IN');
  await page.getByRole('button', { name: 'हिंदी' }).click(); await page.waitForFunction(() => globalThis.recs.length === 2); assert.equal(await page.evaluate(() => globalThis.recs.at(-1).lang), 'hi-IN');
  await page.getByRole('button', { name: 'Pause listening' }).click(); await page.waitForTimeout(400); assert.equal(await page.evaluate(() => globalThis.recs.length), 2, 'it does not start again'); assert.ok(await page.evaluate(() => globalThis.stopped) >= 1); await close();
});
test('[browser] voice: pausing before the microphone question is answered never leaves the microphone on', async () => {
  const { page, close } = await open({ slowMic: true }); await page.getByRole('button', { name: 'Start speaking' }).click(); await page.waitForFunction(() => !!globalThis.allowMic); await page.getByRole('button', { name: 'Pause listening' }).click();
  await page.evaluate(() => globalThis.allowMic()); await page.waitForFunction(() => globalThis.stopped === 1, null, { timeout: 3000 }); await close();
});
test('[browser] voice: an unreachable speech service says so once instead of trying forever, and a browser without speech goes to typing', async () => {
  const { page, close } = await open(); await page.getByRole('button', { name: 'Start speaking' }).click(); await page.waitForFunction(() => globalThis.recs.length === 1); await page.evaluate(() => { const r = globalThis.recs[0]; r.onerror({ error: 'network' }); r.onend(); });
  await page.getByText('could not reach its speech service').waitFor(); await page.waitForTimeout(500); assert.equal(await page.evaluate(() => globalThis.recs.length), 1); await close();
  const b = await open({ none: true }); await b.page.getByRole('button', { name: 'Start speaking' }).click(); await b.page.getByLabel('Describe your business').waitFor(); await b.close();
});
test('[browser] voice: typing builds a plan that can be changed, and nothing is launched from a page that is not signed in', async () => {
  const { page, close } = await open(); const done = page.getByRole('button', { name: 'Done, build my CRM' }); assert.ok(await done.isDisabled()); await page.getByRole('button', { name: 'Type instead' }).click(); await page.getByLabel('Describe your business').fill(SAID); await done.click();
  await page.getByRole('heading', { name: 'Your CRM is ready to check.' }).waitFor(); await page.getByLabel('New stage').fill('Repeat customer'); await page.getByRole('button', { name: 'Add', exact: true }).click(); await page.getByRole('button', { name: 'Remove Visit booked' }).click();
  assert.deepEqual((await page.locator('.vo-stages li').allInnerTexts()).map(t => t.trim()), ['New enquiry', 'Paid', 'Repeat customer']);
  const stock = page.getByRole('button', { name: /^Stock/ }); assert.equal(await stock.getAttribute('aria-pressed'), 'false'); await stock.click(); assert.equal(await stock.getAttribute('aria-pressed'), 'true'); assert.ok(await page.getByRole('button', { name: 'Looks good, launch my CRM' }).isDisabled());
  await looks(page, 'checking the plan'); await close();
});
test('[browser] voice: a business whose words fit is offered the ready-made lead fields, already ticked and easy to leave out; others are not', async () => {
  const plan = async text => { const o = await open(); await o.page.getByRole('button', { name: 'Type instead' }).click(); await o.page.getByLabel('Describe your business').fill(text); await o.page.getByRole('button', { name: 'Done, build my CRM' }).click(); await o.page.getByRole('heading', { name: 'Your CRM is ready to check.' }).waitFor(); return o; };
  const a = await plan('I run a skin clinic in Pune with two doctors.'), box = a.page.getByRole('checkbox', { name: /Clinic lead fields/ }); assert.ok(await box.isChecked()); await box.uncheck(); assert.ok(!(await box.isChecked())); await looks(a.page, 'lead fields offered'); await a.close();
  const b = await plan('We sell furniture to homes and offices in Pune.'); assert.equal(await b.page.getByRole('checkbox', { name: /lead fields/ }).count(), 0); await b.close();
});
test('[browser] voice: the page has no emoji and tells the truth about the recording', async () => {
  const { page, close } = await open(); const text = await page.locator('body').innerText(); assert.doesNotMatch(text, /\p{Extended_Pictographic}/u); assert.match(text, /Chrome uses Google/); await close();
});
