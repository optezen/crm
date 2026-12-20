'use client';
import { useActionState, useState } from 'react';
import { sendLink, signInWithPassword } from './actions';
import { Field } from '../../components/ui/Field';

export function LoginForm({ next }: { next?: string | null }) {
  const [tab, setTab] = useState<'password' | 'magic'>('password');
  const [pwMode, setPwMode] = useState<'signin' | 'signup'>('signin');
  const [rMagic, actMagic, pendingMagic] = useActionState(sendLink, null);
  const [rPw, actPw, pendingPw] = useActionState(signInWithPassword, null);
  const tabButton = (key: 'password' | 'magic', text: string) => <button type="button" onClick={() => setTab(key)} className={`auth-tab${tab === key ? ' is-active' : ''}`} aria-pressed={tab === key}>{text}</button>;

  return <div className="stack">
    <div className="auth-tabs" role="group" aria-label="How to sign in">{tabButton('password', 'Password')}{tabButton('magic', 'Email link')}</div>
    {tab === 'password' ? <form action={actPw} className="stack">
      {next && <input type="hidden" name="next" value={next} />}
      <input type="hidden" name="mode" value={pwMode} />
      <Field id="email" name="email" type="email" label="Work email" autoComplete="email" required />
      <Field id="password" name="password" type="password" label="Password" autoComplete={pwMode === 'signup' ? 'new-password' : 'current-password'} required error={rPw && !rPw.ok ? rPw.message : undefined} />
      <button disabled={pendingPw} className="btn primary auth-submit">{pendingPw ? 'Please wait…' : pwMode === 'signup' ? 'Create account' : 'Sign in'}</button>
      {rPw?.ok && <p role="status" className="ok">{rPw.message}</p>}
      <button type="button" onClick={() => setPwMode(m => (m === 'signin' ? 'signup' : 'signin'))} className="btn quiet auth-submit">{pwMode === 'signin' ? 'Create an account' : 'I already have an account'}</button>
    </form> : <form action={actMagic} className="stack">
      {next && <input type="hidden" name="next" value={next} />}
      <Field id="email-magic" name="email" type="email" label="Work email" autoComplete="email" required error={rMagic && !rMagic.ok ? rMagic.message : undefined} />
      <button disabled={pendingMagic} className="btn primary auth-submit">{pendingMagic ? 'Sending…' : 'Email me a sign-in link'}</button>
      {rMagic?.ok && <p role="status" className="ok">{rMagic.message}</p>}
    </form>}
  </div>;
}
