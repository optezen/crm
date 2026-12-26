'use client';
import { useActionState, useState } from 'react';
import Link from 'next/link';
import { resetPassword, signIn } from './actions';
import { Field } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';
import { loginPath, type Mode } from '../../lib/auth/email';

const labels = {
  signin: 'Sign in', signup: 'Create account', magic: 'Email me a sign-in link',
  forgot: 'Send reset link', resend: 'Resend confirmation email', reset: 'Save new password',
};

/** A password box with a button to see what you typed. */
function PasswordField({ label, creating }: { label: string; creating: boolean }) {
  const [shown, setShown] = useState(false);
  return <div className="field"><label htmlFor="password">{label}</label>
    <div className="pw"><input id="password" name="password" className="input" type={shown ? 'text' : 'password'} autoComplete={creating ? 'new-password' : 'current-password'} minLength={creating ? 8 : undefined} aria-describedby={creating ? 'password-hint' : undefined} required />
      <button type="button" aria-label={shown ? 'Hide what you typed' : 'Show what you typed'} title={shown ? 'Hide' : 'Show'} onClick={() => setShown(s => !s)}><Icon name={shown ? 'eyeoff' : 'eye'} /></button></div>
    {creating && <span id="password-hint" className="hint">Use at least 8 characters.</span>}</div>;
}

export function LoginForm({ next, mode }: { next?: string | null; mode: Mode | 'reset' }) {
  const [fullName, setFullName] = useState('');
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
        {mode === 'signup' && <Field id="fullName" name="fullName" type="text" label="Your name" autoComplete="name" placeholder="Rohan Sharma" maxLength={80} value={fullName} onChange={e => setFullName(e.target.value)} />}
        {mode !== 'reset' && <Field id="email" name="email" type="email" label="Work email" autoComplete="email" placeholder="you@business.com" required value={email} onChange={e => setEmail(e.target.value)} />}
        {(creating || mode === 'signin') && <PasswordField label={mode === 'reset' ? 'New password' : 'Password'} creating={creating} />}
        {mode === 'reset' && <Field id="confirm" name="confirm" label="Confirm new password" type="password" autoComplete="new-password" required />}
        {result && <p className="err" role="alert">{result.message}</p>}
        <button disabled={pending} className="btn primary auth-submit">{pending ? 'Please wait…' : labels[mode]}{!pending && <Icon name="forward" size={16} />}</button>
      </form>}
    {(mode === 'signup' || mode === 'signin') && <div className="auth-links">
      {mode === 'signin' && <Link href={href('forgot')}>Forgot password?</Link>}
      <Link href={href('resend')}>Resend confirmation email</Link></div>}
    {(mode === 'signin' || mode === 'magic') && <p className="auth-switch">New to Optezen? <Link href={href('signup')}>Create an account</Link></p>}
    {mode === 'signup' && <p className="auth-switch">Already have an account? <Link href={href('signin')}>Sign in</Link></p>}
    {mode === 'reset' && <Link href={href('forgot')}>Request a new reset link</Link>}
    {mode !== 'signin' && mode !== 'magic' && mode !== 'signup' && <Link href={href('signin')}>Back to sign in</Link>}
    {result?.ok && <Link href={href(mode === 'signup' ? 'resend' : 'signin')}>Use a different email address</Link>}
  </div>;
}
