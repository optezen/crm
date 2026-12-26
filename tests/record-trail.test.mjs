import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrail, trailAround } from '../src/lib/crm/record-trail.ts';

test('a record steps through the list it was opened from', () => {
  const t = parseTrail('{"href":"/work/leads?stage=New","ids":["a","b","c"]}');
  assert.deepEqual(trailAround(t, 'b'), { back: '/work/leads?stage=New', prevId: 'a', nextId: 'c' });
  assert.deepEqual(trailAround(t, 'a'), { back: '/work/leads?stage=New', prevId: null, nextId: 'b' });
  assert.equal(trailAround(t, 'z'), null); assert.equal(trailAround(null, 'a'), null);
});
test('anything that is not a list on this site is ignored', () => {
  for (const raw of [null, '', 'nope', '[]', '{"href":"https://x.test","ids":["a"]}', '{"href":"//x.test","ids":["a"]}', '{"href":"/\\\\x.test","ids":["a"]}', '{"href":"/work/leads","ids":[1]}']) assert.equal(parseTrail(raw), null, String(raw));
});
