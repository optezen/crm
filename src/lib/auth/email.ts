import { safeNext } from '../ux/nav.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

export type Mode = 'signin' | 'signup' | 'magic' | 'forgot' | 'resend';
export type AuthResult = { ok: boolean; message: string; destination?: string };
const failure = (message: string): AuthResult => ({ ok: false, message });

export function callbackUrl(site: string | undefined, next: unknown, recovery = false) {
  if (!site) return null;
  try {
    const url = new URL('/auth/callback', site);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return null;
    url.searchParams.set('next', safeNext(next) ?? '/work');
    if (recovery) url.searchParams.set('flow', 'recovery');
    return url.toString();
  } catch { return null; }
}

export function loginPath(mode: Mode, next?: string | null, expired = false) {
  const params = new URLSearchParams();
  if (mode !== 'signin') params.set('mode', mode);
  const target = safeNext(next);
  if (target) params.set('next', target);
  if (expired) params.set('expired', '1');
  return '/login' + (params.size ? '?' + params : '');
}

function authError(code?: string): AuthResult {
  switch (code) {
    case 'email_not_confirmed': return failure('Confirm your email before signing in. You can request a new confirmation email below.');
    case 'invalid_credentials': return failure('The email or password was incorrect.');
    case 'otp_expired': return failure('That code is wrong or has expired. Use the code from the latest email, or ask for a new one.');
    case 'weak_password': return failure('Choose a stronger password with letters, numbers and symbols.');
    case 'same_password': return failure('Choose a password different from your current one.');
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return failure('Too many attempts. Wait a few minutes and try again.');
    case 'email_address_not_authorized': return failure('This site cannot send email to that address yet. Contact the administrator.');
    default: return failure('We couldn’t complete your request. Please try again later.');
  }
}

type Auth = SupabaseClient['auth'];
export async function emailAccount(auth: Auth, form: FormData, site?: string): Promise<AuthResult> {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const mode = form.get('mode');
  const next = safeNext(form.get('next')) ?? '/work';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return failure('Enter a valid email address.');
  if (mode === 'signin') {
    if (!password) return failure('Enter your password.');
    const { error } = await auth.signInWithPassword({ email, password });
    return error ? authError(error.code) : { ok: true, destination: next, message: '' };
  }
  if (mode === 'code') {
    // The same email carries a link and a code. The code also works on another phone or browser.
    const token = String(form.get('code') ?? '').replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) return failure('Enter the full code from the email, numbers only.');
    const recovery = form.get('flow') === 'recovery';
    const { data, error } = await auth.verifyOtp({ email, token, type: recovery ? 'recovery' : 'email' });
    if (error) return authError(error.code);
    if (!data?.session) return authError('otp_expired');
    return { ok: true, destination: recovery ? '/auth/reset?next=' + encodeURIComponent(next) : next, message: '' };
  }
  const url = callbackUrl(site, next, mode === 'forgot');
  if (!url) return failure('The email callback address is missing. Contact the administrator.');
  const sent = (message: string): AuthResult => ({ ok: true, message: message + ' Enter the code from the latest email, or open its link in this browser. Check spam if needed.' });
  if (mode === 'signup') {
    if (password.length < 8) return failure('Use at least 8 characters for your password.');
    const fullName = String(form.get('fullName') ?? '').trim().slice(0, 80);
    const { data, error } = await auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: url,
        ...(fullName ? { data: { full_name: fullName } } : {}),
      },
    });
    if (error && !['user_already_exists','email_exists'].includes(error.code ?? '')) return authError(error.code);
    if (data?.session) return { ok: true, destination: next, message: '' };
    // Supabase answers a repeated sign-up as if it were new and sends no email. Someone who typed the
    // right password for an account they already have is let in; everyone else gets the same reply,
    // so the page never says whether an address is registered.
    const existing = await auth.signInWithPassword({ email, password });
    if (!existing.error) return { ok: true, destination: next, message: '' };
    return { ok: true, message: 'If this email is new, we’ve sent a code. Enter it below, or open the link in this browser. Check spam if needed. No email? You may already have an account, so sign in or reset your password.' };
  }
  if (mode === 'forgot') {
    const { error } = await auth.resetPasswordForEmail(email, { redirectTo: url });
    if (error && error.code !== 'user_not_found') return authError(error.code);
    return sent('If you have an account, you’ll receive a password reset email.');
  }
  if (mode === 'resend') {
    const { error } = await auth.resend({ type: 'signup', email, options: { emailRedirectTo: url } });
    if (error && !['user_not_found','email_exists','user_already_exists'].includes(error.code ?? '')) return authError(error.code);
    return sent('If confirmation is still needed, you’ll receive a new email.');
  }
  if (mode === 'magic') {
    const { error } = await auth.signInWithOtp({ email, options: { emailRedirectTo: url, shouldCreateUser: false } });
    if (error && !['otp_disabled','user_not_found','signup_disabled'].includes(error.code ?? '')) return authError(error.code);
    return sent('If you have an account, you’ll receive a sign-in email.');
  }
  return failure('Choose a sign-in method.');
}

export async function changePassword(auth: Auth, form: FormData): Promise<AuthResult> {
  const password = String(form.get('password') ?? '');
  if (password.length < 8) return failure('Use at least 8 characters.');
  if (password !== form.get('confirm')) return failure('The passwords don’t match.');
  const { data, error } = await auth.getUser();
  if (error || !data.user) return failure('Your session expired. Request a new reset link.');
  const updated = await auth.updateUser({ password });
  if (updated.error) return authError(updated.error.code);
  return { ok: true, message: 'Password updated.', destination: safeNext(form.get('next')) ?? '/work' };
}
