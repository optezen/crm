import test from 'node:test';
import assert from 'node:assert/strict';
import { signupEvent, validSignup } from '../src/lib/integrations/signup.ts';
import { onboardNumber } from '../src/lib/integrations/signup-server.ts';
import { signupConfig } from '../src/lib/integrations/env.ts';

const input = { phone: '123456', account: '987654', code: 'code', pin: '123456', template: 'hello', language: 'en_US', country: '91' };
const origin = 'https://www.facebook.com';
const event = { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { messaging_account_ids: [input.account], phone_number_id: input.phone } };
test('signup accepts one Meta account, rejects lookalikes and handles cancellation', () => {
  assert.equal(signupEvent(origin + '.example.org', event), undefined);
  assert.equal(signupEvent(origin, 'bad'), undefined);
  assert.ok(signupEvent(origin, { ...event, event: 'CANCEL' }).error);
  assert.ok(signupEvent(origin, { ...event, data: { ...event.data, messaging_account_ids: ['10000','20000'] } }).error);
  assert.deepEqual(signupEvent(origin, JSON.stringify(event)), { phone: input.phone, account: input.account });
  for (const patch of [{pin:'123'}, {phone:'../me'}, {country:'abcd'}, {template:'x&y'}, {language:null}])
    assert.equal(validSignup({...input, ...patch}), false);
});
test('signup stays hidden until configured and exposes only public IDs', () => {
  const env = { META_APP_ID:'10000', META_WHATSAPP_CONFIG_ID:'20000', META_APP_SECRET:'secret', META_WEBHOOK_VERIFY_TOKEN:'verify',
    NEXT_PUBLIC_SITE_URL:origin, INTEGRATION_GATEWAY_SECRET:'secret', INTEGRATION_ENCRYPTION_KEY:'key' };
  assert.deepEqual(signupConfig(env), {appId:'10000',configId:'20000'});
  for (const key of Object.keys(env)) assert.equal(signupConfig({...env,[key]:undefined}), null);
});
const template = { name:'hello', language:'en_US', status:'APPROVED', components:[{type:'BODY',text:'Hi {{1}}'}] };
function mock(phone = {id:input.phone}, body = template, success = true) {
  const calls = [];
  const replies = [{access_token:'private'}, {data:[phone]}, {data:[body]}, {success}, {success}];
  const run = () => onboardNumber(input,'123','secret',async (url, options) => {
    calls.push({url,options});
    return Response.json(replies.shift());
  });
  return {calls,run};
}
test('registration and subscription follow ownership and template checks, with no credentials in URLs', async () => {
  const {calls,run} = mock();
  assert.equal(await run(),'private');
  assert.ok(calls.every(c => !/secret|private|code=|pin=/.test(c.url)));
  assert.equal(JSON.parse(calls[3].options.body).pin, input.pin);
  assert.ok(calls[4].url.endsWith('/987654/subscribed_apps'));
  const existing = mock({id:input.phone,status:'CONNECTED'});
  await existing.run();
  assert.ok(!existing.calls.some(c => c.url.endsWith('/register')));
});
test('unrelated phones and unusable templates stop before registration', async () => {
  for (const attempt of [mock({id:'11111'}),mock(undefined,{...template,status:'PENDING'}),mock(undefined,{...template,components:[]})]) {
    await assert.rejects(attempt.run());
    assert.ok(attempt.calls.length <= 3);
  }
  await assert.rejects(mock(undefined,undefined,false).run());
});
