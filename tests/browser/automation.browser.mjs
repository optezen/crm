// REAL browser tests (Chromium via Playwright) for the Automation Builder: the real WorkflowStudio rendered on /ux-fixtures/automation with clearly labelled sample data.
// They test what a person sees and does: a readable list of steps, editing in place, adding and moving steps, keyboard-only use, plain-English summary, validation, "Try it" (no writes),
// the AI panel (network MOCKED: there is no AI key in test, so these prove the UI flow only), phone layout and accessibility.
// They do NOT cover saving/publishing (needs a session: see tests/e2e/automation-builder.staging.mjs).
import test, { before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url); const AXE = require.resolve('axe-core/axe.min.js'); const BASE = process.env.BASE_URL;
let browser; const live = []; // every context is closed after its test, even when an assertion fails, so one failure cannot leak pages into the next test
before(async () => { browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }); }); afterEach(async () => { for (const c of live.splice(0)) await c.close().catch(() => {}); }); after(async () => { await browser?.close(); });

const DESKTOP = { width: 1440, height: 900 }, LAPTOP = { width: 1280, height: 720 }, PHONE = { width: 390, height: 844 };
const open = async (query = '', viewport = DESKTOP, o = {}) => {
  const ctx = await browser.newContext({ viewport, hasTouch: !!o.touch, isMobile: !!o.touch }); live.push(ctx); const page = await ctx.newPage();
  const requests = []; page.on('request', r => requests.push({ method: r.method(), url: r.url() }));
  await page.goto(`${BASE}/ux-fixtures/automation${query}`); await page.locator('[data-step]').first().waitFor(); await page.waitForLoadState('networkidle'); // hydrated before the first click
  return { page, requests };
};
const box = loc => loc.boundingBox();
const steps = page => page.locator('[data-step]');
const step = (page, n) => page.getByRole('region', { name: `Step ${n}`, exact: true });
const openStep = (page, n) => step(page, n).locator('.step-open').click();
const titles = page => page.locator('[data-step] .step-title').allTextContents();
const button = (page, name) => page.getByRole('button', { name, exact: true });
const side = page => page.locator('.ed-side');
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const axe = async page => { await page.waitForTimeout(400); /* entry motion finished: fading text has no stable contrast */ await page.addScriptTag({ path: AXE }); return page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(' | ')}`)); };

test('[browser][desktop] the steps read from top to bottom, in order, at a comfortable size, with nothing to zoom or pan', async () => {
  const { page } = await open(); assert.equal(await steps(page).count(), 4);
  assert.deepEqual(await page.locator('[data-step] .step-kind').allTextContents(), ['When this happens', 'Only if', 'Do this', 'Then']);
  const ys = []; for (let i = 0; i < 4; i++) ys.push(await box(steps(page).nth(i))); assert.ok(ys.every((b, i) => i === 0 || (b.y > ys[i - 1].y + ys[i - 1].height && Math.abs(b.x - ys[i - 1].x) < 1)), 'stacked and lined up');
  assert.ok(await page.locator('.step-title').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize)) >= 15, 'step titles are at least 15px'); assert.ok((await overflow(page)) <= 0);
});

test('[browser][desktop] an automation saved by the old canvas (43% zoom, one wide row) opens as the same steps in the same order', async () => {
  const { page } = await open('?v=legacy'); const normal = await open(); assert.deepEqual(await titles(page), await titles(normal.page)); assert.ok((await overflow(page)) <= 0);
});

test('[browser][laptop 1280x720] a long automation keeps every step reachable with the keyboard alone', async () => {
  const { page } = await open('?v=long', LAPTOP); assert.equal(await steps(page).count(), 8); const last = steps(page).last().locator('.step-open');
  await steps(page).first().locator('.step-open').focus(); for (let i = 0; i < 30 && !(await last.evaluate(e => e === document.activeElement)); i++) await page.keyboard.press('Tab');
  assert.ok(await last.evaluate(e => e === document.activeElement), 'Tab reaches the last step'); const b = await box(last); assert.ok(b.y >= 0 && b.y < LAPTOP.height, 'and it scrolled into view');
  await page.keyboard.press('Enter'); assert.equal(await last.getAttribute('aria-expanded'), 'true');
});

test('[browser][desktop] pressing a step opens it in place, one at a time; Done closes it and keeps your place', async () => {
  const { page } = await open(); await openStep(page, 2); assert.ok(await page.getByLabel('Condition 1 value').isVisible()); assert.ok(await step(page, 2).getByText('Carry on only if this is true.').isVisible());
  await openStep(page, 4); assert.equal(await page.getByLabel('Condition 1 value').count(), 0, 'opening another step closes the first'); assert.ok(await page.getByLabel('What needs doing?').isVisible());
  await page.getByLabel('What needs doing?').fill('Send the price list'); await button(page, 'Done').click(); assert.equal(await page.getByLabel('What needs doing?').count(), 0);
  assert.match(await step(page, 4).innerText(), /Send the price list/, 'the card shows the change'); assert.ok(await step(page, 4).locator('.step-open').evaluate(e => e === document.activeElement), 'focus returns to the step');
  await button(page, 'Undo').click(); assert.ok(!/Send the price list/.test(await step(page, 4).innerText()), 'Undo brings the old words back'); await button(page, 'Redo').click(); assert.match(await step(page, 4).innerText(), /Send the price list/);
});

test('[browser][desktop] plain-English summary names the trigger, the condition and each action, with no template syntax', async () => {
  const { page } = await open(); const t = await page.getByRole('region', { name: 'Summary' }).innerText();
  assert.match(t, /When a lead is created, and only if Lead source equals “website”, Optezen will give the lead to the next employee in turn/); assert.match(t, /then add a to-do “Call \[Contact name\]” for whoever has the lead, due in 1 day/); assert.ok(!t.includes('{{'));
  const l = await open('?v=long'); assert.match(await l.page.getByRole('region', { name: 'Summary' }).innerText(), /ask for a whatsapp message “Hi \[Contact name\], thanks for getting in touch\.”/);
});

test('[browser][desktop] no dragging needed: add a step exactly where you want it, move it, remove it, all from the keyboard', async () => {
  const { page } = await open(); const press = async (loc, key = 'Enter') => { await loc.focus(); await page.keyboard.press(key); };
  await press(button(page, 'Add a step after step 3')); const pick = page.getByRole('group', { name: 'Choose a step' }); assert.ok(await pick.isVisible());
  await press(pick.getByRole('button', { name: /Tell someone/ })); assert.equal(await steps(page).count(), 5); assert.equal((await titles(page))[3], 'Tell someone', 'right after step 3, before the old step 4');
  assert.equal(await step(page, 4).locator('.step-open').getAttribute('aria-expanded'), 'true', 'the new step opens for editing'); assert.ok(await step(page, 4).locator('.step-open').evaluate(e => e === document.activeElement), 'and has the focus');
  await press(button(page, 'Move up')); assert.equal((await titles(page))[2], 'Tell someone'); assert.ok(await button(page, 'Move up').isDisabled(), 'an action cannot go above "only if"');
  await press(step(page, 3).getByRole('button', { name: 'Remove' })); assert.equal(await steps(page).count(), 4); assert.ok(!(await titles(page)).includes('Tell someone'));
  await press(button(page, 'Add a step')); await press(pick.getByRole('button', { name: /^Wait/ })); assert.match((await titles(page))[4], /wait/i, 'the button at the end adds at the end');
});

test('[browser][desktop] validation: a missing value is explained at the top, on the step and on the field, blocks turning on, and clears once fixed', async () => {
  const { page } = await open('?v=blank'); const fix = page.getByRole('region', { name: 'Problems to fix' });
  assert.match(await fix.innerText(), /1 thing to fix before you turn it on/); assert.match(await fix.innerText(), /Condition 1 \(Lead source equals\) needs a value/); assert.match(await fix.innerText(), /choose “is empty”/);
  assert.equal(await page.locator('.step.bad').count(), 1); assert.match(await step(page, 2).locator('.step-open').innerText(), /Condition 1/, 'the problem is part of the step’s own name');
  assert.ok(await button(page, 'Turn on').isDisabled(), 'cannot be turned on with a problem'); assert.ok(await button(page, 'Save for later').isVisible(), 'unfinished work can still be kept, and the button says so');
  await fix.getByRole('button', { name: /Show me step 2/ }).click(); const field = page.getByLabel('Condition 1 value'); assert.equal(await field.getAttribute('aria-invalid'), 'true'); assert.ok(await page.locator('#cond-err-0').isVisible());
  await field.fill('website'); assert.equal(await fix.count(), 0, 'the problem disappears as soon as it is fixed'); assert.equal(await page.locator('.step.bad').count(), 0); assert.ok(await button(page, 'Turn on').isEnabled()); assert.ok(await button(page, 'Save').isEnabled());
});

test('[browser][desktop] turning on asks first, says in words what will happen, and can be cancelled', async () => {
  const { page, requests } = await open(); const mark = requests.length; await button(page, 'Turn on').click(); const d = page.getByRole('dialog', { name: 'Turn this on' }); assert.ok(await d.isVisible());
  assert.match(await d.innerText(), /When a lead is created/); await d.getByRole('button', { name: 'Not now' }).click(); assert.ok(!(await d.isVisible())); assert.deepEqual(requests.slice(mark).filter(r => r.method !== 'GET'), [], 'nothing was sent');
});

test('[browser][desktop] Try it runs on sample data, explains each step, can show "would not run", and makes NO writes', async () => {
  const { page, requests } = await open(); await button(page, 'Try it').click(); const p = side(page); assert.match(await p.innerText(), /Just pretend\.\s*Nothing is saved, changed or sent\./);
  const mark = requests.length; await p.getByRole('button', { name: 'See what happens' }).click(); const res = p.getByRole('region', { name: 'What would happen' }); await res.waitFor();
  const t = await res.innerText(); assert.match(t, /This would run\. 2 actions would happen/); assert.match(t, /Call Asha Patel/); assert.match(t, /would happen/i);
  assert.ok(!(await p.getByLabel('Lead source').isVisible()), 'the sample folds away after a run so the result is in view'); await p.getByText('Pretend this happened').click(); await p.getByLabel('Lead source').fill('phone'); assert.ok(await res.getByText(/You changed something/).isVisible(), 'a stale result says so');
  await p.getByRole('button', { name: 'Try again' }).click(); assert.match(await res.innerText(), /would not run for that sample/); assert.match(await res.innerText(), /stops here/i); assert.match(await res.innerText(), /would stop here and do nothing/);
  const after = requests.slice(mark); assert.deepEqual(after.filter(r => r.method !== 'GET'), [], 'no POST/server action during a try'); assert.deepEqual(after.filter(r => /supabase|\/api\//.test(r.url)), [], 'no API or database call during a try');
});

test('[browser][desktop] Try it with a wait and an outside message: waits are not slept, nothing is sent', async () => {
  const { page } = await open('?v=long'); await button(page, 'Try it').click(); await side(page).getByRole('button', { name: 'See what happens' }).click();
  const t = await page.getByRole('region', { name: 'What would happen' }).innerText(); assert.match(t, /would wait/i); assert.match(t, /Preview does not wait/); assert.match(t, /Nothing is sent until a whatsapp provider is connected, and never from a preview/);
});

test('[browser][desktop] Ask AI: honest when not set up; when set up, a drafted automation is offered for editing (network mocked)', async () => {
  const r = await open(); await button(r.page, 'Ask AI').click(); assert.ok(await r.page.getByText('The assistant is not set up.').isVisible()); assert.equal(await button(r.page, 'Make it for me').count(), 0);
  const { page } = await open('?ai=1'); const bodies = [];
  await page.route('**/api/ai/stream', async route => { bodies.push(JSON.parse(route.request().postData())); const ev = [{ type: 'start', conversationId: '11111111-1111-4111-8111-111111111111' }, { type: 'text', text: 'Here is a draft.' },
    { type: 'done', conversationId: '11111111-1111-4111-8111-111111111111', text: 'Here is a draft you can edit.', replayed: false, plans: [], proposals: [{ id: '22222222-2222-4222-8222-222222222222', kind: 'workflow', title: 'Call new website leads', status: 'pending', payload: { summary: 'Assigns the lead and creates a call task.', preview: ['When a lead is created', '1. Assign in rotation'] } }] }];
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: ev.map(e => `data: ${JSON.stringify(e)}\n\n`).join('') }); });
  await button(page, 'Ask AI').click(); const p = side(page), go = p.getByRole('button', { name: 'Make it for me' }); assert.ok(await go.isDisabled());
  await p.getByLabel('What should this automation do?').fill('When a website lead arrives, call them tomorrow'); await go.click();
  const prop = p.getByRole('group', { name: 'Proposed automation: Call new website leads' }); await prop.waitFor(); assert.equal(bodies[0].message, 'Create an automation: When a website lead arrives, call them tomorrow'); assert.equal(bodies[0].conversationId, null);
  assert.match(await prop.innerText(), /Assigns the lead and creates a call task/); assert.equal(await prop.getByRole('link', { name: 'Open it' }).getAttribute('href'), '/automations/new?proposal=22222222-2222-4222-8222-222222222222');
  assert.match(await prop.innerText(), /Opening this replaces the steps you have now/, 'warns that unsaved work would be replaced');
});

test('[browser][phone 390x844] fits without sideways scrolling and every control is big enough to tap', async () => {
  const { page } = await open('?v=default', PHONE, { touch: true }); assert.ok((await overflow(page)) <= 0, 'no horizontal scroll');
  const big = async (loc, name) => { const b = await box(loc); assert.ok(b && b.height >= 44 && b.width >= 44, `${name} is at least 44px: ${JSON.stringify(b)}`); };
  for (const name of ['Try it', 'Ask AI', 'Undo', 'Save', 'Turn on', 'Add a step', 'Add a step after step 3']) await big(button(page, name), name);
  for (let i = 0; i < 4; i++) { const b = await box(steps(page).nth(i)); assert.ok(b.x >= 0 && b.x + b.width <= PHONE.width, `step ${i + 1} fits the screen`); }
  await step(page, 4).locator('.step-open').tap(); for (const name of ['Done', 'Move up', 'Remove']) await big(step(page, 4).getByRole('button', { name, exact: true }), name); assert.ok((await overflow(page)) <= 0);
  await button(page, 'Add a step').tap(); await page.getByRole('group', { name: 'Choose a step' }).getByRole('button', { name: /^Wait/ }).tap(); assert.equal(await steps(page).count(), 5); assert.ok((await overflow(page)) <= 0);
  await button(page, 'Try it').tap(); await page.waitForTimeout(500); /* the panel has slid in */ const s = await box(side(page)); assert.ok(s.x >= 0 && s.x + s.width <= PHONE.width, 'the panel stays on screen'); await side(page).getByRole('button', { name: 'Close' }).tap(); assert.equal(await side(page).count(), 0);
});

test('[browser][accessibility] no serious axe violations: step open, choices, try-it result, validation errors, AI panel, dialog, phone', async () => {
  let { page } = await open(); await openStep(page, 4); assert.deepEqual(await axe(page), [], 'a step open'); await button(page, 'Add a step after step 3').click(); assert.deepEqual(await axe(page), [], 'choices'); await button(page, 'Turn on').click(); assert.deepEqual(await axe(page), [], 'dialog');
  ({ page } = await open()); await button(page, 'Try it').click(); await side(page).getByRole('button', { name: 'See what happens' }).click(); assert.deepEqual(await axe(page), [], 'try-it result');
  ({ page } = await open('?v=blank')); await page.getByRole('button', { name: /Show me step 2/ }).click(); assert.deepEqual(await axe(page), [], 'validation errors');
  ({ page } = await open('?ai=1')); await button(page, 'Ask AI').click(); assert.deepEqual(await axe(page), [], 'AI panel');
  ({ page } = await open('?v=long', PHONE, { touch: true })); await steps(page).first().locator('.step-open').tap(); assert.deepEqual(await axe(page), [], 'phone');
});

test('[browser][desktop] screenshots for human review (written to test-results/automation-builder/, not asserted)', async () => {
  const { mkdirSync } = await import('node:fs'); mkdirSync('test-results/automation-builder', { recursive: true });
  for (const [name, q, vp, act] of [['desktop-default', '', DESKTOP, null], ['desktop-step', '', DESKTOP, p => openStep(p, 2)], ['desktop-choices', '', DESKTOP, p => button(p, 'Add a step after step 3').click()], ['desktop-try', '', DESKTOP, async p => { await button(p, 'Try it').click(); await side(p).getByRole('button', { name: 'See what happens' }).click(); }],
    ['desktop-problem', '?v=blank', DESKTOP, null], ['desktop-long', '?v=long', DESKTOP, null], ['phone-default', '', PHONE, null], ['phone-step', '', PHONE, p => openStep(p, 4)]]) {
    const { page } = await open(q, vp, { touch: vp === PHONE }); if (act) await act(page); await page.waitForTimeout(400); await page.screenshot({ path: `test-results/automation-builder/${name}.png`, fullPage: true });
  }
});
