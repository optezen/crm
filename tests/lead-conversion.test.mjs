import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateLeadConversion } from '../src/lib/crm/validate.ts';

const leadId = '00000000-0000-0000-0000-000000000001';
const valid = { leadId, accountName: '  Acme   Inc  ', dealTitle: '  Acme  rollout ', dealAmount: '1250.50' };

test('lead conversion normalizes names and keeps the amount as an exact decimal string', () => {
  assert.deepEqual(validateLeadConversion(valid), {
    ok: true,
    value: { leadId, accountName: 'Acme Inc', dealTitle: 'Acme rollout', dealAmount: '1250.50' },
  });
  assert.equal(validateLeadConversion({ ...valid, dealAmount: '.5' }).value.dealAmount, '0.5');
});

test('lead conversion rejects missing identifiers, names, and amounts', () => {
  assert.equal(validateLeadConversion({ ...valid, leadId: 'bad' }).ok, false);
  assert.equal(validateLeadConversion({ ...valid, accountName: '   ' }).ok, false);
  assert.equal(validateLeadConversion({ ...valid, dealTitle: '' }).ok, false);
  assert.equal(validateLeadConversion({ ...valid, dealAmount: '' }).ok, false);
});

test('lead conversion rejects negative, over-precision, and oversized amounts', () => {
  for (const dealAmount of ['-1', '1.234', '1000000000000', '1e3', 'NaN']) {
    assert.equal(validateLeadConversion({ ...valid, dealAmount }).ok, false, dealAmount);
  }
});

test('server action validates payloads and follows the returned deal from both conversion statuses', () => {
  const source = readFileSync('src/app/(app)/work/deals/actions.ts', 'utf8');
  assert.match(source, /if \(!input \|\| typeof input !== 'object' \|\| Array\.isArray\(input\)\)/);
  assert.match(source, /validateLeadConversion\(input as Record<string, unknown>\)/);
  assert.match(source, /status !== 'ok' && status !== 'already_converted'/);
  assert.match(source, /return \{ ok: true, dealId, accountId, status \}/);
  const button = readFileSync('src/components/crm/ConvertLeadButton.tsx', 'utf8');
  assert.match(button, /useState\(''\).*dealAmount/s);
  assert.doesNotMatch(button, /25000|\$\{leadName\} Co\./);
  assert.match(button, /router\.push\(`\/work\/deals\/\$\{res\.dealId\}`\)/);
});
