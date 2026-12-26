// The code a client pastes into a website: it must carry the key and address given, and nothing that could break out of the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SNIPPETS, developerBrief, snippet } from '../src/lib/integrations/snippets.ts';
const url = 'https://crm.example.test/api/forms/submit', key = 'k_test_123';
for (const id of SNIPPETS.map(s => s.id)) test(`${id}: has the address, the key and a repeat-safe id`, () => {
  const code = snippet(id, url, key);
  assert.ok(code.includes(url)); assert.ok(code.includes(key)); assert.match(code, /idempotency/i); assert.ok(!/undefined|\[object/.test(code));
});
test('wordpress: one key covers the four common form plugins', () => { const c = snippet('wordpress', url, key); for (const h of ['wpcf7', 'wpforms', 'elementor_pro', 'gform']) assert.ok(c.includes(h), h); });
test('developer message names the address and key', () => { const b = developerBrief(url, key); assert.ok(b.includes(url) && b.includes(key)); });
