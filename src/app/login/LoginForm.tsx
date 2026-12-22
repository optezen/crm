'use client';
import { useActionState, useState } from 'react';
import Link from 'next/link';
import { resetPassword, signIn } from './actions';
import { Field } from '../../components/ui/Field';
import { loginPath, type Mode } from '../../lib/auth/email';

const labels = {
  signin: 'Sign in', signup: 'Create account', magic: 'Email me a sign-in link',
  forgot: 'Send reset link', resend: 'Resend confirmation email', reset: 'Save new password',
};

export function LoginForm({ next, mode }: { next?: string | null; mode: Mode | 'reset' }) {
  const [email, setEmail] = useState('');
  const [result, action, pending] = useActionState(mode === 'reset' ? resetPassword : signIn, null);
  const href = (target: Mode) => loginPath(target, next);
  const creating = mode === 'signup' || mode === 'reset';
  return <div className="stack">
    {(mode === 'signin' || mode === 'magic') && <nav className="auth-tabs" aria-label="How to sign in">
      <Link className={'btn auth-tab' + (mode === 'signin' ? ' is-active' : '')} aria-current={mode === 'signin' ? 'page' : undefined} href={href('signin')}>Password</Link>
      <Link className={'btn auth-tab' + (mode === 'magic' ? ' is-active' : '')} aria-current={mode === 'magic' ? 'page' : undefined} href={href('magic')}>Email link</Link>
    </nav>}
    {result?.ok ? <p role="status">{result.message}</p> :
      <form action={action} className="stack">
        {next && <input type="hidden" name="next" value={next} />}
        <input type="hidden" name="mode" value={mode} />
        {mode !== 'reset' && <Field id="email" name="email" type="email" label="Email address" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />}
        {(creating || mode === 'signin') && <Field id="password" name="password" type="password"
          label={mode === 'reset' ? 'New password' : 'Password'} autoComplete={creating ? 'new-password' : 'current-password'}
          minLength={creating ? 8 : undefined} hint={creating ? 'Use at least 8 characters.' : undefined} required />}
        {mode === 'reset' && <Field id="confirm" name="confirm" label="Confirm new password" type="password" autoComplete="new-password" required />}
        {result && <p className="err" role="alert">{result.message}</p>}
        <button disabled={pending} className="btn primary auth-submit">{pending ? 'Please wait…' : labels[mode]}</button>
      </form>}
    {mode === 'signin' && <Link href={href('forgot')}>Forgot password?</Link>}
    {(mode === 'signin' || mode === 'magic') && <Link className="btn auth-submit" href={href('signup')}>Create an account</Link>}
    {(mode === 'signup' || mode === 'signin') && <Link href={href('resend')}>Resend confirmation email</Link>}
    {mode === 'reset' && <Link href={href('forgot')}>Request a new reset link</Link>}
    {mode !== 'signin' && mode !== 'magic' && <Link href={href('signin')}>Back to sign in</Link>}
    {result?.ok && <Link href={href(mode === 'signup' ? 'resend' : 'signin')}>Use a different email address</Link>}
  </div>;
}
