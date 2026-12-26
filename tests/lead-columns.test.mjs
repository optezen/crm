import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLeadColumnPreferences } from '../src/lib/crm/lead-columns.ts';

test('lead column preferences fall back for malformed or obsolete stored data', () => {
  for (const raw of [null, undefined, '{', '"email"', '{}', '["obsolete"]']) {
    assert.deepEqual(parseLeadColumnPreferences(raw), ['email', 'source', 'owner', 'tags', 'created'], String(raw));
  }
});

test('lead column preferences retain only unique supported columns', () => {
  assert.deepEqual(parseLeadColumnPreferences('["notes","email","notes","hidden"]'), ['notes', 'email']);
  assert.deepEqual(parseLeadColumnPreferences('[]'), []);
});
