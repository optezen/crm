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
const open = async (path, viewport = { width: 1440, height: 900 }, touch = false, map = false) => { const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch }); live.push(ctx); const page = await ctx.newPage(); const posts = []; page.on('request', r => { if (r.method() !== 'GET') posts.push(r.url()); }); await page.goto(`${BASE}/ux-fixtures/${path}`); await page.waitForLoadState('networkidle'); if (path === 'blueprint' && !map) await page.getByRole('button', { name: 'Cards', exact: true }).click(); return { page, posts }; };
const stage = (page, name) => page.getByRole('region', { name: new RegExp(`^Stage \\d+: ${name}$`) });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const axe = async page => { await page.waitForTimeout(400); await page.addScriptTag({ path: AXE }); return page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(' | ')}`)); };

test('[browser][blueprint] every stage is a card that says where a lead can go next', async () => {
  const { page } = await open('blueprint'); assert.equal(await page.getByRole('list', { name: 'Stages' }).locator('> li').count(), 5);
  assert.match(await stage(page, 'New').innerText(), /Tell managers if it waits here for 1 day/); assert.match(await stage(page, 'New').innerText(), /Can go to\s*Contacted\s*2 rules/); assert.match(await stage(page, 'Won').innerText(), /Nothing comes after this/);
  assert.match(await page.getByRole('region', { name: 'From any stage' }).innerText(), /Lost/); assert.ok((await overflow(page)) <= 0);
});

test('[browser][blueprint] the map shows a box per stage and a named line per move, and edits in a panel beside it', async () => {
  const { page, posts } = await open('blueprint', undefined, false, true); const map = page.getByRole('region', { name: 'Blueprint map' }), side = page.locator('.bm-side');
  assert.equal(await map.locator('.bmap-node').count(), 5); assert.equal(await map.locator('.bmap-move').count(), 3); assert.ok((await overflow(page)) <= 0);
  await map.getByRole('button', { name: /^New/ }).first().click(); await side.getByRole('heading', { name: 'New' }).waitFor(); const lines = await map.locator('.bmap-move').count();
  await side.getByLabel('Add a place to go after New').click(); await side.getByRole('button', { name: 'Won', exact: true }).click(); assert.ok(await side.getByRole('region', { name: 'Rules for moving to Won' }).isVisible()); assert.equal(await map.locator('.bmap-move').count(), lines + 1, 'the new move is drawn');
  await side.getByLabel('Write a note').check(); assert.ok(await map.getByRole('button', { name: /from New to Won, 1 rule$/ }).isVisible()); assert.deepEqual(await axe(page), []);
  await side.getByRole('button', { name: 'Remove this move' }).click(); assert.equal(await map.locator('.bmap-move').count(), lines); assert.deepEqual(posts, []);
});

test('[browser][blueprint] add a place to go, choose its rules, and remove it again, with the keyboard', async () => {
  const { page } = await open('blueprint'); const s = stage(page, 'New'); await s.getByLabel('Add a place to go after New').focus(); await page.keyboard.press('Enter'); await s.getByRole('button', { name: 'Visit booked' }).press('Enter');
  const r = page.getByRole('region', { name: 'Rules for moving to Visit booked' }); assert.ok(await r.isVisible()); assert.equal(await r.getByLabel('What should the button say?').inputValue(), 'Move to Visit booked');
  await r.getByLabel('Write a note').check(); await r.getByLabel('Something to tick off (optional)').fill('Asked for a good time'); await page.keyboard.press('Enter'); await r.getByLabel('Something to tick off (optional)').fill('Sent the address'); await page.keyboard.press('Enter');
  assert.ok(await r.getByText('Asked for a good time').isVisible()); assert.ok(await r.getByText('Sent the address').isVisible()); await r.getByRole('button', { name: 'Done' }).click(); assert.equal(await r.count(), 0);
  assert.match(await s.innerText(), /Visit booked\s*2 rules/); await s.getByRole('button', { name: /Visit booked/ }).click(); await page.getByRole('button', { name: 'Remove this move' }).click(); assert.ok(!/Visit booked/.test(await s.locator('.moves').innerText().then(t => t)));
});

test('[browser][blueprint] add, limit and remove a stage; a repeated name is refused in words', async () => {
  const { page } = await open('blueprint'); const field = page.getByLabel('Add another stage'); await field.fill('won'); await page.keyboard.press('Enter'); await page.getByRole('alert').filter({ hasText: 'There is already a stage called won.' }).waitFor();
  await field.fill('Thinking'); await page.keyboard.press('Enter'); const s = stage(page, 'Thinking'); await s.waitFor(); await s.locator('.step-open').click(); await s.getByLabel(/Tell someone if a lead waits here too long/).check(); await s.getByLabel('After how many hours?').fill('48'); assert.match(await s.innerText(), /for 2 days/);
  await s.getByRole('button', { name: 'Remove this stage' }).click(); assert.equal(await s.count(), 0);
});

test('[browser][blueprint] Try it says yes or not yet, with reasons, and writes nothing', async () => {
  const { page, posts } = await open('blueprint'); await button(page, 'Try it').click(); const p = page.locator('.ed-side'); assert.match(await p.innerText(), /No leads are changed/); assert.match(await p.getByRole('status').innerText(), /Not yet/);
  await p.getByLabel('Note').fill('Spoke to them'); assert.match(await p.getByRole('status').innerText(), /Yes\. The lead moves to Contacted/); await p.getByLabel('Which move?').selectOption({ label: 'Visit booked to Won' }); assert.match(await p.getByRole('status').innerText(), /Not yet/, 'an employee may not do this one');
  await p.getByLabel('Who is doing it?').selectOption('manager'); assert.match(await p.getByRole('status').innerText(), /Yes\. The lead moves to Won/); assert.deepEqual(posts, []);
});

test('[browser][blueprint] Ask AI changes the cards but saves nothing (network mocked), and says so when it fails', async () => {
  const { page } = await open('blueprint'); let ok = false;
  await page.route('**/api/blueprints/ai-draft', async route => { const b = JSON.parse(route.request().postData()); if (!ok) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'The assistant is not set up.' }) }); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ definition: { ...b.currentDefinition, states: [...b.currentDefinition.states, 'Paid'] }, name: 'x', reply: 'Added Paid.' }) }); });
  await button(page, 'Ask AI').click(); const p = page.locator('.ed-side'); await p.getByLabel('What should change?').fill('Add a paid stage'); await p.getByRole('button', { name: 'Change it for me' }).click(); await p.getByText('The assistant is not set up.').waitFor(); assert.equal(await stage(page, 'Paid').count(), 0);
  ok = true; await p.getByLabel('What should change?').fill('Add a paid stage'); await p.getByRole('button', { name: 'Change it for me' }).click(); await p.getByText('Added Paid.').waitFor(); assert.ok(await stage(page, 'Paid').isVisible());
});

test('[browser][blueprint] phone: no sideways scrolling, controls at least 44px; no serious axe violations on phone or desktop', async () => {
  const { page } = await open('blueprint', PHONE, true); assert.ok((await overflow(page)) <= 0);
  for (const l of [button(page, 'Try it'), button(page, 'Turn on'), page.locator('.move').first(), stage(page, 'New').getByLabel('Add a place to go after New')]) { const b = await l.boundingBox(); assert.ok(b.height >= 44, `at least 44px: ${JSON.stringify(b)}`); }
  await page.locator('.move').first().tap(); assert.ok((await overflow(page)) <= 0, 'rules fit too'); assert.deepEqual(await axe(page), [], 'phone, rules open');
  const d = await open('blueprint'); await d.page.locator('.move').first().click(); await button(d.page, 'Try it').click(); assert.deepEqual(await axe(d.page), [], 'desktop, rules and Try it'); await button(d.page, 'Turn on').click(); assert.deepEqual(await axe(d.page), [], 'dialog');
});

test('[browser][call list] one person at a time, "No answer" knows which try it is, Skip shows the next person, accessible and tappable', async () => {
  for (const [vp, touch] of [[{ width: 1280, height: 800 }, false], [PHONE, true]]) {
    const { page } = await open('calls', vp, touch); assert.ok(await page.getByRole('heading', { name: 'Asha Patel (sample)' }).isVisible()); assert.equal(await page.getByRole('link', { name: /^Call \+/ }).getAttribute('href'), 'tel:+15550100');
    assert.match(await page.getByRole('button', { name: /No answer/ }).innerText(), /Try again tomorrow/); assert.equal(await page.locator('button.action').count(), 4); assert.ok((await page.locator('button.action').first().boundingBox()).height >= 44);
    assert.ok((await overflow(page)) <= 0); assert.deepEqual(await axe(page), []); await button(page, 'Skip').click(); assert.ok(await page.getByRole('heading', { name: 'Ravi Kumar (sample)' }).isVisible()); assert.match(await page.locator('main').innerText(), /called 1 time before/);
  }
});
