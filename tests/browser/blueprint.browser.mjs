// REAL browser tests (Chromium via Playwright) for the blueprint editor and the call list, rendered on /ux-fixtures/blueprint and /ux-fixtures/calls with clearly labelled sample data.
// They cover layout, editing, "Try it", keyboard use, phone size and accessibility. Saving needs a session, so it is not covered here (rules and storage: tests/blueprints.test.mjs).
import test, { before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url); const AXE = require.resolve('axe-core/axe.min.js'); const BASE = process.env.BASE_URL;
let browser; const live = [];
before(async () => { browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }); }); afterEach(async () => { for (const c of live.splice(0)) await c.close().catch(() => {}); }); after(async () => { await browser?.close(); });
const PHONE = { width: 390, height: 844 };
const open = async (path, viewport = { width: 1440, height: 900 }, touch = false) => { const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch }); live.push(ctx); const page = await ctx.newPage(); const posts = []; page.on('request', r => { if (r.method() !== 'GET') posts.push(r.url()); }); await page.goto(`${BASE}/ux-fixtures/${path}`); await page.waitForLoadState('networkidle'); return { page, posts }; };
const stage = (page, name) => page.getByRole('region', { name: new RegExp(`^Stage \\d+: ${name}$`) });
const pick = (page, name) => page.getByRole('list', { name: 'Stages' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
const picture = page => page.getByRole('region', { name: 'Whole process' });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const axe = async page => { await page.waitForTimeout(400); await page.addScriptTag({ path: AXE }); return page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(' | ')}`)); };

test('[browser][blueprint] the list shows every stage, and the one you press opens beside it', async () => {
  const { page } = await open('blueprint'); assert.equal(await page.getByRole('list', { name: 'Stages' }).locator('> li').count(), 5); assert.match(await page.getByRole('list', { name: 'Stages' }).innerText(), /New\s*Alert after 1 day/);
  assert.match(await stage(page, 'New').innerText(), /Called them\s*Contacted\s*2 rules/); assert.match(await stage(page, 'New').innerText(), /It can also go to Lost, from any stage/); await pick(page, 'Won'); assert.match(await stage(page, 'Won').innerText(), /Nothing comes after this stage/); assert.equal(await stage(page, 'New').count(), 0);
  await page.locator('#stage-any').click(); assert.match(await page.getByRole('region', { name: 'From any stage' }).innerText(), /Lost/); assert.ok((await overflow(page)) <= 0);
});

test('[browser][blueprint] the picture draws every move by name, fits, and follows the list both ways', async () => {
  const { page, posts } = await open('blueprint/calling'); const pic = picture(page), box = name => pic.locator('.bmap-node').filter({ has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) }); await pic.locator('[data-shape=curve]').waitFor(); assert.equal(await pic.locator('.bmap-node').count(), 13); assert.equal(await pic.locator('.bmap > svg > path').count(), 23); assert.equal(await pic.locator('.bmap-name').count(), 23, 'every line has its name'); assert.ok(!/no room/.test(await pic.innerText()));
  assert.match(await box('Lost Lead').innerText(), /From Pre-Qualified, No-Show, Consultation Completed, Active Nurture, Contact in Future/); await box('Call Attempt 3').click(); assert.ok(await stage(page, 'Call Attempt 3').isVisible()); await pick(page, 'Active Nurture'); assert.equal(await box('Active Nurture').getAttribute('aria-pressed'), 'true'); assert.equal(await pic.locator('.bmap > svg > path.ln-lit').count(), 3, 'its moves stand out');
  await pic.getByRole('button', { name: 'Re-engaged', exact: true }).click(); assert.ok(await page.getByRole('region', { name: 'Rules for moving to Pre-Qualified' }).isVisible()); assert.equal(await pic.locator('.bmap > svg > path.ln-lit').count(), 1);
  for (const width of [1440, 1100, 900, 827, 676]) { await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(200); assert.ok((await overflow(page)) <= 0, `page fits ${width}`); assert.ok(await pic.evaluate(e => e.scrollWidth <= e.clientWidth), `picture fits ${width}`); assert.equal(await pic.locator('.bmap-name').count(), 23, `every name shows at ${width}`); }
  assert.deepEqual(await axe(page), []); assert.deepEqual(posts, []);
});

test('[browser][blueprint] a move can keep the lead in its stage: in the picture, the list, the rules and Try it', async () => {
  const { page, posts } = await open('blueprint/calling'), pic = picture(page), s = () => stage(page, 'Consultation Completed'); await pic.getByRole('button', { name: 'Still Thinking', exact: true }).click(); assert.ok(await page.getByRole('region', { name: 'Rules for staying in Consultation Completed' }).isVisible());
  assert.match(await s().locator('.bx-move[aria-expanded=true]').innerText(), /Still Thinking\s+Stays in Consultation Completed/); await button(page, 'Try it').click(); await page.locator('#sim-note').fill('Wants a week'); assert.match(await page.locator('.ed-side').innerText(), /Yes\. The lead stays in Consultation Completed\./);
  await pick(page, 'Active Nurture'); await stage(page, 'Active Nurture').getByLabel('Add another place to go after Active Nurture').click(); await button(stage(page, 'Active Nurture'), 'Stay in Active Nurture').click(); await pic.getByRole('button', { name: 'Stay in Active Nurture', exact: true }).waitFor({ timeout: 3000 });
  assert.equal(await page.locator('.fix').count(), 0); assert.deepEqual(await axe(page), []); assert.deepEqual(posts, []);
});

test('[browser][blueprint] a new move appears in the picture at once', async () => {
  const { page } = await open('blueprint'); await picture(page).locator('[data-shape=rows]').waitFor(); const lines = await picture(page).locator('.bmap > svg > path').count(); await pick(page, 'Contacted'); await stage(page, 'Contacted').getByLabel('Add another place to go after Contacted').click(); await button(stage(page, 'Contacted'), 'New').click();
  await picture(page).getByRole('button', { name: 'Move to New', exact: true }).waitFor({ timeout: 3000 }); assert.equal(await picture(page).locator('.bmap > svg > path').count(), lines + 1);
});

test('[browser][blueprint] add a place to go, choose its rules, and remove it again, with the keyboard', async () => {
  const { page } = await open('blueprint'); const s = stage(page, 'New'); await s.getByLabel('Add another place to go after New').focus(); await page.keyboard.press('Enter'); await s.getByRole('button', { name: 'Visit booked' }).press('Enter');
  const r = page.getByRole('region', { name: 'Rules for moving to Visit booked' }); assert.ok(await r.isVisible()); assert.equal(await r.getByLabel('What should the button say?').inputValue(), 'Move to Visit booked');
  await r.getByLabel('Write a note').check(); await r.getByLabel('Something to tick off (optional)').fill('Asked for a good time'); await page.keyboard.press('Enter'); await r.getByLabel('Something to tick off (optional)').fill('Sent the address'); await page.keyboard.press('Enter');
  assert.ok(await r.getByText('Asked for a good time').isVisible()); assert.ok(await r.getByText('Sent the address').isVisible()); await r.getByRole('button', { name: 'Done' }).click(); assert.equal(await r.count(), 0);
  assert.match(await s.innerText(), /Visit booked\s*2 rules/); await s.locator('.bx-move', { hasText: 'Visit booked' }).click(); await button(page, 'Remove this move').click(); assert.equal(await s.locator('.bx-move').count(), 1);
});

test('[browser][blueprint] add, limit and remove a stage; a repeated name is refused in words', async () => {
  const { page } = await open('blueprint'); const field = page.getByLabel('Add another stage'); await field.fill('won'); await page.keyboard.press('Enter'); await page.getByRole('alert').filter({ hasText: 'There is already a stage called won.' }).waitFor();
  await field.fill('Thinking'); await page.keyboard.press('Enter'); const s = stage(page, 'Thinking'); await s.waitFor(); await s.getByLabel(/Tell someone if a lead waits here too long/).check(); await s.getByLabel('After how many hours?').fill('48'); assert.match(await page.getByRole('list', { name: 'Stages' }).innerText(), /Thinking\s*Alert after 2 days/); assert.equal(await picture(page).locator('.bmap-node', { hasText: 'Thinking' }).count(), 1);
  await s.getByRole('button', { name: 'Remove this stage' }).click(); await s.waitFor({ state: 'detached', timeout: 3000 }); await picture(page).locator('.bmap-node', { hasText: 'Thinking' }).waitFor({ state: 'detached', timeout: 3000 });
});

test('[browser][blueprint] Try it says yes or not yet, with reasons, and writes nothing', async () => {
  const { page, posts } = await open('blueprint'); await button(page, 'Try it').click(); const p = page.locator('.ed-side'); assert.match(await p.innerText(), /No leads are changed/); assert.match(await p.getByRole('status').innerText(), /Not yet/);
  await p.getByLabel('Note').fill('Spoke to them'); assert.match(await p.getByRole('status').innerText(), /Yes\. The lead moves to Contacted/); await p.getByLabel('Which move?').selectOption({ label: 'Visit booked to Won' }); assert.match(await p.getByRole('status').innerText(), /Not yet/, 'an employee may not do this one');
  await p.getByLabel('Who is doing it?').selectOption('manager'); assert.match(await p.getByRole('status').innerText(), /Yes\. The lead moves to Won/); assert.deepEqual(posts, []);
});

test('[browser][blueprint] Ask AI changes the stages but saves nothing (network mocked), and says so when it fails', async () => {
  const { page } = await open('blueprint'); let ok = false;
  await page.route('**/api/blueprints/ai-draft', async route => { const b = JSON.parse(route.request().postData()); if (!ok) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'The assistant is not set up.' }) }); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ definition: { ...b.currentDefinition, states: [...b.currentDefinition.states, 'Paid'] }, name: 'x', reply: 'Added Paid.' }) }); });
  await button(page, 'Ask AI').click(); const p = page.locator('.ed-side'); await p.getByLabel('What should change?').fill('Add a paid stage'); await p.getByRole('button', { name: 'Change it for me' }).click(); await p.getByText('The assistant is not set up.').waitFor(); assert.equal(await picture(page).locator('.bmap-node', { hasText: 'Paid' }).count(), 0);
  ok = true; await p.getByLabel('What should change?').fill('Add a paid stage'); await p.getByRole('button', { name: 'Change it for me' }).click(); await p.getByText('Added Paid.').waitFor(); assert.ok(await picture(page).locator('.bmap-node', { hasText: 'Paid' }).isVisible());
});

test('[browser][blueprint] phone: the list, then the stage, and back; no sideways scrolling, controls at least 44px; no serious axe violations on phone or desktop', async () => {
  const { page } = await open('blueprint', PHONE, true); assert.ok((await overflow(page)) <= 0); assert.equal(await picture(page).isVisible(), false); assert.equal(await stage(page, 'New').isVisible(), false); assert.deepEqual(await axe(page), [], 'phone, list');
  const big = async l => { const b = await l.boundingBox(); assert.ok(b.height >= 44, `at least 44px: ${JSON.stringify(b)}`); }; for (const l of [button(page, 'Try it'), button(page, 'Turn on'), page.locator('#stage-0'), page.locator('#stage-any')]) await big(l);
  await pick(page, 'New'); assert.ok(await stage(page, 'New').isVisible()); assert.equal(await page.locator('.bx-list').isVisible(), false); assert.equal(await page.evaluate(() => document.activeElement.id), 'bx-title');
  for (const l of [page.locator('.bx-move').first(), button(page, 'All stages'), stage(page, 'New').getByLabel('Add another place to go after New')]) await big(l);
  await page.locator('.bx-move').first().tap(); assert.ok((await overflow(page)) <= 0, 'rules fit too'); assert.deepEqual(await axe(page), [], 'phone, rules open'); await button(page, 'All stages').click(); assert.ok(await page.locator('#stage-0').isVisible()); assert.equal(await page.evaluate(() => document.activeElement.id), 'stage-0');
  const d = await open('blueprint'); await d.page.locator('.bx-move').first().click(); await button(d.page, 'Try it').click(); assert.deepEqual(await axe(d.page), [], 'desktop, rules and Try it'); await button(d.page, 'Turn on').click(); assert.deepEqual(await axe(d.page), [], 'dialog');
});

test('[browser][call list] one person at a time, "No answer" knows which try it is, Skip shows the next person, accessible and tappable', async () => {
  for (const [vp, touch] of [[{ width: 1280, height: 800 }, false], [PHONE, true]]) {
    const { page } = await open('calls', vp, touch); assert.ok(await page.getByRole('heading', { name: 'Asha Patel (sample)' }).isVisible()); assert.equal(await page.getByRole('link', { name: /^Call \+/ }).getAttribute('href'), 'tel:+15550100');
    assert.match(await page.getByRole('button', { name: /No answer/ }).innerText(), /Try again tomorrow/); assert.equal(await page.locator('button.action').count(), 4); assert.ok((await page.locator('button.action').first().boundingBox()).height >= 44);
    assert.ok((await overflow(page)) <= 0); assert.deepEqual(await axe(page), []); await button(page, 'Skip').click(); assert.ok(await page.getByRole('heading', { name: 'Ravi Kumar (sample)' }).isVisible()); assert.match(await page.locator('main').innerText(), /called 1 time before/);
  }
});
