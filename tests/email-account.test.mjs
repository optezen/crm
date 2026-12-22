import test from 'node:test';
import assert from 'node:assert/strict';
import { callbackUrl, loginPath, emailAccount, changePassword } from '../src/lib/auth/email.ts';

const site = 'https://crm.example.test';
const email = 'owner@example.test';
const invite = '/invite/' + 'a'.repeat(64);
const form = values => {
  const f = new FormData();
  for (const [key, value] of Object.entries(values)) f.set(key, value);
  return f;
};

test('email callbacks stay on the configured origin and preserve a valid invitation', () => {
  assert.equal(callbackUrl(undefined, invite), null);
  assert.equal(callbackUrl('http://unsafe.test', invite), null);
  assert.equal(callbackUrl(site, '//evil.test'), site + '/auth/callback?next=%2Fwork');
  assert.equal(new URL(callbackUrl(site, invite)).searchParams.get('next'), invite);
  assert.equal(loginPath('signup', 'https://evil.test'), '/login?mode=signup');
});

test('sign up waits for confirmation unless Supabase returns a session', async () => {
  const input = form({ email, mode: 'signup', password: 'sample-password', next: invite });
  for (const session of [null, {}]) {
    const result = await emailAccount({ signUp: async args => {
      assert.equal(args.email, email);
      assert.equal(args.options.emailRedirectTo, callbackUrl(site, invite));
      return { data: { session } };
    } }, input, site);
    assert.equal(result.ok, true);
    assert.equal(result.destination, session ? invite : undefined);
  }
  input.set('password', 'short');
  assert.equal((await emailAccount({}, input, site)).ok, false);
});

test('sign-in never creates a new account and invalid credentials do not leak provider messages', async () => {
  const input = form({email, mode:'signin', password:'sample-password', next:'//bad.test'});
  const auth = {signInWithPassword: async () => ({error: null})};
  assert.equal((await emailAccount(auth, input)).destination, '/work');
  const error = { code: 'invalid_credentials', message: 'private details' };
  const result = await emailAccount({signInWithPassword: async () => ({error})}, input);
  assert.equal(result.ok, false);
  assert.doesNotMatch(result.message, /private details/);
});

test('resend, magic link and recovery use separate provider operations', async () => {
  const auth = {
    resend: async args => {
      assert.equal(args.type, 'signup');
      assert.equal(args.options.emailRedirectTo, callbackUrl(site, invite));
      return {};
    },
    signInWithOtp: async args => {
      assert.equal(args.options.shouldCreateUser, false);
      return {};
    },
    resetPasswordForEmail: async (address, opts) => {
      assert.equal(address, email);
      assert.equal(opts.redirectTo, callbackUrl(site, invite, true));
      return { error: { code: 'user_not_found' } };
    },
  };
  for (const mode of ['resend','magic','forgot']) {
    const reply = await emailAccount(auth, form({ email, mode, next: invite }), site);
    assert.equal(reply.ok, true);
    assert.equal(reply.destination, undefined);
  }
});

test('new password requires matching input and a verified user before update', async () => {
  let updates = 0;
  const input = form({ password: 'sample-password', confirm: 'different' });
  assert.equal((await changePassword({}, input)).ok, false);
  input.set('confirm','sample-password');
  const auth = {
    getUser: async () => ({ data: { user: null } }),
    updateUser: async () => { updates++; return {}; },
  };
  assert.equal((await changePassword(auth, input)).ok, false);
  assert.equal(updates, 0);
  auth.getUser = async () => ({data:{user:{id:'verified'}}});
  assert.equal((await changePassword(auth, input)).destination, '/work');
  assert.equal(updates, 1);
});
