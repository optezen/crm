// The everyday screens (home for an owner, lead, bills, stock, board) with sample data: what they show, that filters work, and that they are readable by everyone on a desktop, a phone and in the dark.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url); const AXE = require.resolve('axe-core/axe.min.js'); const BASE = process.env.BASE_URL;
let browser; before(async () => { browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }); }); after(async () => { await browser?.close(); });
const open = async (path, viewport = { width: 1440, height: 900 }) => { const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage(); await page.goto(`${BASE}/ux-fixtures/${path}`); await page.waitForLoadState('networkidle').catch(() => {}); return { page, close: () => ctx.close() }; };
const axe = async page => { await page.addScriptTag({ path: AXE }); const r = await page.evaluate(() => globalThis.axe.run(document, { resultTypes: ['violations'] })); return r.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).slice(0, 4).join(', ')}`); };

for (const path of ['manager', 'board', 'lead', 'lead/blueprint', 'lead/history', 'lead-fields', 'assistant', 'bills', 'bills?reading=1', 'bills?draft=1', 'stock']) test(`[browser][fixture data] ${path}: one main heading, accessible in light and dark, nothing slides sideways on a phone or tablet`, async () => {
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
test('[browser][fixture data] lead page: Actions reaches the note and task boxes, the next to-do shows once, and nothing spills on any width', async () => {
  const { page, close } = await open('lead'); const menu = page.locator('.ld-do summary', { hasText: 'Actions' });
  await menu.click(); await page.getByRole('button', { name: 'Add note', exact: true }).click(); assert.equal(await page.evaluate(() => document.activeElement.id), 'note'); assert.equal(await page.locator('.ld-do details[open]').count(), 0, 'the menu closes');
  await menu.click(); await page.getByRole('button', { name: 'Add task', exact: true }).click(); assert.equal(await page.evaluate(() => document.activeElement.id), 'title');
  assert.equal(await page.getByText('Call about the quote').count(), 1); assert.ok(await page.getByText('Send the price list').isVisible());
  await menu.click(); assert.ok(await page.getByRole('button', { name: 'Book consultation' }).isVisible()); assert.deepEqual(await axe(page), []); await page.keyboard.press('Escape');
  for (const width of [1440, 1181, 1024, 768, 390, 340]) { await page.setViewportSize({ width, height: 900 }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `no sideways scroll at ${width}`); }
  await page.setViewportSize({ width: 1440, height: 900 }); assert.deepEqual(await axe(page), []); await close();
});
test('[browser][fixture data] lead page: the arrows and the back button follow the list you came from', async () => {
  const { page, close } = await open('lead'); const href = name => page.getByRole('link', { name }).getAttribute('href');
  assert.deepEqual([await href('Back to leads'), await href('Previous lead'), await href('Next lead')], ['/work/leads', '/work/leads/l0', '/work/leads/l2']);
  await page.goto(`${BASE}/ux-fixtures/leads?stage=New`); await page.waitForFunction(() => sessionStorage.getItem('leads-trail')); await page.goto(`${BASE}/ux-fixtures/lead`); await page.waitForFunction(() => document.querySelector('.ld-back').getAttribute('href') !== '/work/leads');
  assert.deepEqual([await href('Back to leads'), await href('Previous lead'), await href('Next lead')], ['/ux-fixtures/leads?stage=New', '/work/leads/a1', '/work/leads/a3']); await close();
});
test('[browser][fixture data] contacts: the list has named views, tick-box filters and a footer that stays, and fits every width', async () => {
  const { page, close } = await open('contacts'); assert.equal((await page.locator('.zl-pick').innerText()).trim(), 'Key customers'); const panel = page.locator('#contacts-filters');
  assert.deepEqual(await axe(page), []); await page.locator('.zl-do summary', { hasText: 'Actions' }).click(); assert.ok(await page.getByRole('link', { name: 'Export these contacts' }).isVisible()); await page.keyboard.press('Escape');
  const foot = await page.locator('.lt-foot').boundingBox(); assert.ok(foot.y + foot.height <= 900); assert.match(await page.locator('.lt-foot').innerText(), /Total records 3/);
  await panel.getByLabel('Find a filter').fill('acc'); assert.ok(await panel.locator('summary', { hasText: 'Account' }).isVisible()); assert.ok(!(await panel.locator('summary', { hasText: 'Owner' }).isVisible())); await panel.getByLabel('Find a filter').fill('');
  for (const width of [1440, 1024, 768, 390, 340]) { await page.setViewportSize({ width, height: 900 }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `no sideways scroll at ${width}`); }
  await page.setViewportSize({ width: 1440, height: 900 }); const request = page.waitForRequest(q => new URL(q.url()).pathname === '/work/contacts' && !new URL(q.url()).searchParams.has('tag')); await panel.locator('summary', { hasText: 'Tag' }).click(); await request; await close();
});
test('[browser][fixture data] contact page: details first, everything linked is one press away, and the arrows follow the contact list', async () => {
  const { page, close } = await open('contacts'); await page.waitForFunction(() => sessionStorage.getItem('contacts-trail')); await page.goto(`${BASE}/ux-fixtures/contact`); await page.waitForFunction(() => document.querySelector('.ld-back').getAttribute('href') !== '/work/contacts');
  const href = name => page.getByRole('link', { name }).getAttribute('href'); assert.deepEqual([await href('Back to contacts'), await href('Previous contact'), await href('Next contact')], ['/ux-fixtures/contacts', '/work/contacts/c1', '/work/contacts/c3']);
  await page.getByRole('navigation', { name: 'Related list' }).getByRole('link', { name: /^Deals/ }).click(); assert.ok(await page.getByRole('link', { name: 'Two rooms' }).isVisible()); assert.deepEqual(await axe(page), []);
  for (const width of [1440, 1024, 768, 390, 340]) { await page.setViewportSize({ width, height: 900 }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `no sideways scroll at ${width}`); } await close();
});
test('[browser][fixture data] scan: an exact code finds its item, an unclear name asks which one, and nothing can be recorded on a guess', async () => {
  const { page, close } = await open('stock'); await page.getByRole('button', { name: 'Scan', exact: true }).click(); const box = page.getByRole('dialog', { name: 'Scan stock barcode or SKU' }), save = box.getByRole('button', { name: 'Record stock out' });
  await box.getByLabel('Barcode, SKU or item name').fill('sku'); assert.match(await box.innerText(), /2 items match\. Which one\?/); assert.ok(await save.isDisabled()); assert.deepEqual(await axe(page), []);
  await box.getByRole('button', { name: 'Face serum 30 ml' }).click(); assert.match(await box.innerText(), /On hand: 8 pcs/); assert.ok(await save.isEnabled()); await box.getByLabel('Barcode, SKU or item name').fill('zzz'); assert.ok(await save.isDisabled()); await close();
});
test('[browser][fixture data] scan: allowing the camera after closing the window turns it straight off again', async () => {
  const { page, close } = await open('stock'); await page.evaluate(() => { globalThis.stopped = 0; Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => new Promise(r => { globalThis.allow = () => r({ getTracks: () => [{ stop() { globalThis.stopped++; } }] }); }) } }); });
  await page.getByRole('button', { name: 'Scan', exact: true }).click(); await page.getByRole('button', { name: 'Use camera' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).last().click(); await page.evaluate(() => globalThis.allow()); await page.waitForTimeout(100); assert.equal(await page.evaluate(() => globalThis.stopped), 1); await close();
});
test('[browser][fixture data] lead page: sections can be moved and hidden with named buttons, and the window is accessible on a phone', async () => {
  const { page, close } = await open('lead/blueprint', { width: 390, height: 844 }); await page.getByRole('button', { name: 'Still thinking' }).click(); assert.match(await page.getByRole('dialog', { name: 'Still thinking' }).innerText(), /Stays in\s+New[\s\S]*Stay in New/); await page.getByRole('button', { name: 'Close' }).click(); await page.getByRole('button', { name: 'Customize layout' }).click(); const box = page.getByRole('dialog', { name: 'Customize lead page' });
  assert.deepEqual(await axe(page), []); assert.ok(await box.evaluate(e => e.scrollWidth <= e.clientWidth), 'fits a phone'); const spills = () => box.locator('.ll-item').evaluateAll(l => l.filter(e => e.scrollWidth > e.clientWidth || e.getBoundingClientRect().right > e.closest('.ll-col').getBoundingClientRect().right).length); assert.equal(await spills(), 0); await page.setViewportSize({ width: 1440, height: 900 }); assert.equal(await spills(), 0, 'buttons stay inside their boxes'); await page.setViewportSize({ width: 390, height: 844 }); await box.getByRole('button', { name: 'Hide Notes' }).click(); assert.ok(await box.getByRole('button', { name: 'Show Notes' }).isVisible());
  await box.getByRole('button', { name: 'Move Details to the left column' }).click(); assert.ok(await box.getByRole('button', { name: 'Move Details to the main column' }).isVisible()); await close();
});
test('[browser][fixture data] Ask AI: speaking fills the box for you to check, and it says where the sound goes', async () => {
  const { page, close } = await open('assistant'); await page.evaluate(() => { globalThis.SpeechRecognition = class { start() { globalThis.rec = this; } stop() { this.onend?.(); } }; });
  await page.getByRole('button', { name: 'Ask AI' }).click(); const p = page.getByRole('dialog', { name: 'Assistant' }); assert.match(await p.innerText(), /may send the sound to its maker/); await p.getByRole('button', { name: 'Speak your request' }).click();
  await page.evaluate(() => { const r = [{ transcript: 'Show late to-dos' }]; r.isFinal = true; globalThis.rec.onresult({ resultIndex: 0, results: [r] }); }); await page.waitForFunction(() => [...document.querySelectorAll('[role=dialog] textarea, [role=dialog] input')].some(e => e.value === 'Show late to-dos'), null, { timeout: 3000 }); assert.equal(await p.getByLabel('Message').inputValue(), 'Show late to-dos'); assert.deepEqual(await axe(page), []); await close();
});
test('[browser][fixture data] create lead: every section and the business\'s own fields, saving keeps or clears the form, readable on every width', async () => {
  const { page, close } = await open('new'); const form = page.locator('.zf-page');
  assert.deepEqual(await form.locator('legend').allInnerTexts(), ['Lead information', 'Address information', 'Description information', 'Tracking']);
  for (const n of ['First name', 'Mobile', 'Walk-in date', 'Annual revenue (INR)', 'Clinicia invoice ID', 'Zip code', 'UTM ad set', 'Still thinking description']) assert.ok(await form.getByLabel(n).first().isVisible(), n);
  await form.getByLabel('First name').fill('Asha'); await form.getByLabel('Amount paid (INR)').fill('1200'); await form.getByLabel('Call 1 done').selectOption('Yes'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await form.getByText('Saved.').waitFor();
  await form.getByLabel('First name').fill('Asha'); await form.getByLabel('Amount paid (INR)').fill('1200'); await page.getByRole('button', { name: 'Save and new' }).click(); await form.getByText('Asha was saved').waitFor();
  assert.deepEqual([await form.getByLabel('First name').inputValue(), await form.getByLabel('Amount paid (INR)').inputValue(), await page.evaluate(() => document.activeElement.name)], ['', '', 'firstName']);
  await page.evaluate(() => scrollTo(0, document.querySelector('[name=utmMedium]').getBoundingClientRect().top + scrollY - 500)); await page.waitForTimeout(150); assert.ok(await page.getByRole('button', { name: 'Save and new' }).evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'Save stays in view');
  for (const width of [1440, 1024, 768, 390, 340]) { await page.setViewportSize({ width, height: 900 }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `no sideways scroll at ${width}`); } await close();
});
test('[browser][fixture data] lead fields: add the ready-made set, add and remove a field, hide a saved one, and save', async () => {
  const { page, close } = await open('lead-fields'); await page.getByRole('button', { name: 'Add clinic fields' }).click(); assert.equal(await page.getByRole('button', { name: 'Add clinic fields' }).count(), 0); assert.ok(await page.getByText(/dropdowns have no choices yet/).isVisible());
  await page.getByRole('button', { name: 'Add field to Tracking' }).click(); await page.getByRole('button', { name: 'Save fields' }).click(); await page.getByText('Every field needs a name').waitFor();
  await page.getByLabel('Name', { exact: true }).fill('Referrer'); await page.getByRole('button', { name: 'Hide Budget' }).click(); await page.getByRole('button', { name: 'Save fields' }).click(); await page.getByText('Saved.').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Hide Referrer' }).isVisible()); assert.ok(await page.getByRole('button', { name: 'Show Budget' }).isVisible()); assert.equal(await page.getByRole('button', { name: /^Remove/ }).count(), 0); await close();
});
test('[browser][fixture data] lead page: empty details can be hidden and stay hidden, details fold away, and the buttons can edit, log a call and ask before deleting', async () => {
  const { page, close } = await open('lead'); const about = page.locator('.ld-about'), menu = page.locator('.ld-do summary', { hasText: 'Actions' });
  assert.ok(await about.getByText('Patel Interiors').isVisible()); const industry = about.locator('dt', { hasText: 'Industry' });
  assert.equal(await industry.count(), 1); await about.getByRole('button', { name: 'Hide empty fields' }).click(); assert.equal(await industry.count(), 0); await page.reload(); await about.getByRole('button', { name: 'Show 2 empty fields' }).waitFor(); assert.equal(await industry.count(), 0);
  await about.locator(':scope > summary').click(); assert.ok(!(await about.getByText('Patel Interiors').isVisible()));
  await page.getByRole('button', { name: 'Edit', exact: true }).click(); assert.equal(await page.evaluate(() => document.activeElement.id), 'lf-fullName', 'Edit unfolds the details'); assert.equal(await page.locator('#lf-f_amount_paid').inputValue(), '1200');
  await menu.click(); await page.getByRole('button', { name: 'Log a call' }).click(); assert.equal(await page.locator('#lc-phone').inputValue(), '+10000000001'); assert.deepEqual(await axe(page), []); await page.keyboard.press('Escape');
  await menu.click(); await page.getByRole('button', { name: 'Delete lead' }).click(); assert.ok(await page.getByRole('heading', { name: 'Delete Asha Patel?' }).isVisible()); await page.getByRole('button', { name: 'Keep it' }).click(); await close();
});
test('[browser][fixture data] lead page: a pencil changes one value in place, Escape puts it back, and an error keeps what was typed', async () => {
  const { page, close } = await open('lead'); const about = page.locator('.ld-about'), pen = about.getByRole('button', { name: 'Change Company' });
  await pen.click(); const box = about.getByRole('textbox', { name: 'Company', exact: true }).first(); assert.equal(await box.inputValue(), 'Patel Interiors'); await page.keyboard.press('Escape'); await pen.waitFor(); await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Change Company');
  await pen.click(); await box.fill('New name'); await about.getByRole('button', { name: 'Save Company' }).click(); await about.getByRole('alert').first().waitFor(); assert.equal(await box.inputValue(), 'New name'); assert.deepEqual(await axe(page), []); await about.getByRole('button', { name: 'Cancel' }).click();
  await about.getByRole('button', { name: 'Change Rating' }).click(); assert.equal(await about.getByRole('combobox', { name: 'Rating', exact: true }).first().inputValue(), 'Warm'); await close();
});
test('[browser][fixture data] lead timeline: grouped by day, filtered by kind, and Interactions keeps calls and appointments', async () => {
  const { page, close } = await open('lead/history'); const rows = page.locator('.lh-day li'); assert.deepEqual(await page.locator('.lh-day h3').allInnerTexts(), ['1 Jan 2030', '31 Dec 2029']); assert.equal(await rows.count(), 5);
  await page.getByLabel('Show only').selectOption('Notes'); assert.equal(await rows.count(), 1); await page.getByRole('button', { name: 'Interactions' }).click(); assert.equal(await rows.count(), 2);
  assert.equal(await page.getByRole('link', { name: /^Notes/ }).getAttribute('href'), '/work/leads/a2#notes'); await close();
});
test('[browser][fixture data] lead page: the tabs and the related list stay in view while the page scrolls', async () => {
  const { page, close } = await open('lead', { width: 1440, height: 700 }); await page.evaluate(() => scrollTo(0, 600)); await page.waitForTimeout(100); assert.ok(await page.evaluate(() => scrollY) > 300);
  for (const sel of ['.ll-bar', '.ld-related']) { const y = (await page.locator(sel).boundingBox()).y; assert.ok(y > 40 && y < 200, `${sel} at ${y}`); } await close();
});
