import test from 'node:test';
import assert from 'node:assert/strict';
import { r2ConfigFromEnv, presignUpload, presignDownload, headObject, contentDisposition } from '../src/lib/files/r2.ts';
import { filesPurgeTick } from '../src/lib/workers/ticks.ts';

const cfg = { accountId: 'a'.repeat(32), accessKeyId: 'test-key', secretAccessKey: 'test-secret', bucket: 'optezen-files' };
const key = 'org/11111111-1111-4111-8111-111111111111/2026/12/22222222-2222-4222-8222-222222222222';

test('config needs every R2 value and a sane account id / bucket', () => {
  assert.equal(r2ConfigFromEnv({}), null);
  assert.equal(r2ConfigFromEnv({ R2_ACCOUNT_ID: 'x', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET: 'b-1' }), null);
  assert.deepEqual(r2ConfigFromEnv({ R2_ACCOUNT_ID: cfg.accountId, R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET: 'optezen-files' })?.bucket, 'optezen-files');
});

test('signed URLs are short-lived, query-signed and bound to our key and content type', async () => {
  const up = new URL(await presignUpload(cfg, key, 'image/png'));
  assert.equal(up.host, `${cfg.accountId}.r2.cloudflarestorage.com`);
  assert.equal(up.pathname, `/optezen-files/${key}`);
  assert.equal(up.searchParams.get('X-Amz-Expires'), '600');
  assert.match(up.searchParams.get('X-Amz-SignedHeaders'), /content-type/);
  assert.ok(up.searchParams.get('X-Amz-Signature'));
  const down = new URL(await presignDownload(cfg, key, 'Rate card.pdf', 'application/pdf'));
  assert.equal(down.searchParams.get('X-Amz-Expires'), '300');
  assert.match(down.searchParams.get('response-content-disposition'), /^attachment;/);
  await assert.rejects(presignUpload(cfg, '../other-bucket/x', 'image/png'));
});

test('only raster images open inline; names cannot break the header', () => {
  assert.match(contentDisposition('a.png', 'image/png'), /^inline;/);
  assert.match(contentDisposition('x.html', 'text/plain'), /^attachment;/);
  assert.equal(contentDisposition('a"b\\c.pdf', 'application/pdf').includes('a"b'), false);
  assert.match(contentDisposition('रिपोर्ट.pdf', 'application/pdf'), /filename\*=UTF-8''%E0/);
});

test('HEAD reports size and type, 404 means not uploaded', async () => {
  const seen = [];
  const ok = await headObject(cfg, key, async (req) => { seen.push(req.method); return new Response(null, { status: 200, headers: { 'content-length': '42', 'content-type': 'image/png; x=1' } }); });
  assert.deepEqual(ok, { size: 42, contentType: 'image/png' });
  assert.equal(await headObject(cfg, key, async () => new Response(null, { status: 404 })), null);
  await assert.rejects(headObject(cfg, key, async () => new Response(null, { status: 403 })));
  assert.deepEqual(seen, ['HEAD']);
});

test('purge deletes objects first, then the rows', async () => {
  const calls = [];
  const db = { rpc: async (fn, args) => { calls.push(fn); return fn === 'files_purge_claim' ? { data: [{ id: 'i1', object_key: 'k1' }, { id: 'i2', object_key: 'k2' }], error: null } : { data: args.p_ids.length, error: null }; } };
  let removed;
  const r = await filesPurgeTick(db, async keys => { calls.push('r2'); removed = keys; });
  assert.deepEqual(calls, ['files_purge_claim', 'r2', 'files_purge_done']);
  assert.deepEqual(removed, ['k1', 'k2']);
  assert.deepEqual(r, { busy: false, stats: { purged: 2 } });
  await assert.rejects(filesPurgeTick(db, async () => { throw new Error('r2 down'); }));
});
