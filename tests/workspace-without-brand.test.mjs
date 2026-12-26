import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutMissingColumns } from '../src/lib/workspace/resolve.ts';

const run = async (...answers) => { const asked = []; const r = await withoutMissingColumns(async c => { asked.push(c); return answers[asked.length - 1]; }); return { r, asked }; };
test('a database without the logo and address columns still opens, with the name alone', async () => {
  const { r, asked } = await run({ error: { code: '42703' } }, { error: null, data: [1] });
  assert.deepEqual(r.data, [1]); assert.equal(asked.length, 2); assert.doesNotMatch(asked[1], /slug|logo/);
});
test('an up-to-date database is asked once, and any other error is passed on', async () => {
  assert.equal((await run({ error: null })).asked.length, 1);
  const { r, asked } = await run({ error: { code: '42501' } }); assert.equal(asked.length, 1); assert.equal(r.error.code, '42501');
});
