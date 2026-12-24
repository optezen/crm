// The everyday screens (home for an owner, lead, bills, stock, board) with sample data: what they show, that filters work, and that they are readable by everyone on a desktop, a phone and in the dark.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url); const AXE = require.resolve('axe-core/axe.min.js'); const BASE = process.env.BASE_URL;
let browser; before(async () => { browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }); }); after(async () => { await browser?.close(); });
const open = async (path, viewport = { width: 1440, height: 900 }) => { const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage(); await page.goto(`${BASE}/ux-fixtures/${path}`); await page.waitForLoadState('networkidle').catch(() => {}); return { page, close: () => ctx.close() }; };
const axe = async page => { await page.addScriptTag({ path: AXE }); const r = await page.evaluate(() => globalThis.axe.run(document, { resultTypes: ['violations'] })); return r.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).slice(0, 4).join(', ')}`); };

for (const path of ['manager', 'board', 'lead', 'bills', 'bills?reading=1', 'bills?draft=1', 'stock']) test(`[browser][fixture data] ${path}: one main heading, accessible in light and dark, nothing slides sideways on a phone or tablet`, async () => {
  const { page, close } = await open(path); assert.equal(await page.locator('h1').count(), 1); assert.deepEqual(await axe(page), [], 'light');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await page.waitForTimeout(250); assert.deepEqual(await axe(page), [], 'dark');
  for (const width of [900, 390]) { await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(100); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `fits ${width}px`); }
  assert.deepEqual(await axe(page), [], 'phone'); await close();
});
test('[browser][fixture data] board: search and owner narrow the cards, and each stage can add a lead to itself', async () => {
  const { page, close } = await open('board'); const card = n => page.locator('.kanban-card', { hasText: n });
  await page.getByLabel('Find a lead on this board').fill('lead b'); assert.equal(await card('Sample Lead A').count(), 0); assert.equal(await card('Sample Lead B').count(), 1);
  await page.getByLabel('Find a lead on this board').fill(''); await page.getByLabel("Show one person's cards").selectOption('Me'); assert.equal(await card('Sample Lead A').count(), 1); assert.equal(await card('Sample Lead B').count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Add lead to Qualified' }).getAttribute('href'), '/work/leads/new?stage=Qualified'); await close();
});
test('[browser][fixture data] bills: the filter shows only what it says, and a phone shows the list or the bill, never both', async () => {
  const { page, close } = await open('bills?show=paid'); const list = page.getByRole('region', { name: 'All bills' });
  assert.equal(await list.locator('li').count(), 1); assert.match(await list.innerText(), /INV-0002/); assert.ok(await page.getByRole('article', { name: 'Bill INV-0004' }).isVisible()); await close();
  const a = await open('bills', { width: 390, height: 844 }); assert.ok(await a.page.locator('.bill-list').isVisible()); assert.ok(!(await a.page.locator('.paper').isVisible())); await a.close();
  const b = await open('bills?reading=1', { width: 390, height: 844 }); assert.ok(!(await b.page.locator('.bill-list').isVisible())); assert.ok(await b.page.locator('.paper').isVisible()); assert.ok(await b.page.getByRole('link', { name: 'All bills' }).isVisible()); await b.close();
});
test('[browser][fixture data] stock: low and finished items are counted apart and can be shown alone', async () => {
  const { page, close } = await open('stock?show=out'); assert.equal(await page.locator('.stock-table tbody tr').count(), 1); assert.match(await page.locator('.stock-table').innerText(), /Sun cream[\s\S]*Finished/);
  assert.match(await page.locator('.num-tile', { hasText: 'Running low' }).innerText(), /1/); await close();
});
test('[browser][fixture data] lead: the stage you are on is marked and the next one is a single press away', async () => {
  const { page, close } = await open('lead'); assert.ok(await page.getByRole('button', { name: 'Move to Quote sent' }).isVisible()); assert.match(await page.locator('.stepper [aria-current]').innerText(), /Qualified/); await close();
});
