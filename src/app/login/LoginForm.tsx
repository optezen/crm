'use client';
import { useActionState, useState } from 'react';
import { sendLink, signInWithPassword } from './actions';
import { Field } from '../../components/ui/Field';

export function LoginForm({ next }: { next?: string | null }) {
  const [tab, setTab] = useState<'password' | 'magic'>('password');
  const [pwMode, setPwMode] = useState<'signin' | 'signup'>('signin');
  const [rMagic, actMagic, pendingMagic] = useActionState(sendLink, null);
  const [rPw, actPw, pendingPw] = useActionState(signInWithPassword, null);

  return (
    <div className="stack">
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className={`btn ${tab === 'password' ? 'primary' : ''}`} onClick={() => setTab('password')}>
          Email & Password
        </button>
        <button type="button" className={`btn ${tab === 'magic' ? 'primary' : ''}`} onClick={() => setTab('magic')}>
          Magic Link
        </button>
      </div>

      {tab === 'password' ? (
        <form action={actPw} className="stack">
          {next && <input type="hidden" name="next" value={next} />}
          <input type="hidden" name="mode" value={pwMode} />
          <Field id="email" name="email" type="email" label="Work email" autoComplete="email" required />
          <Field
            id="password"
            name="password"
            type="password"
            label="Password"
            autoComplete={pwMode === 'signup' ? 'new-password' : 'current-password'}
            required
            error={rPw && !rPw.ok ? rPw.message : undefined}
          />
          <button className="btn primary" disabled={pendingPw}>
            {pendingPw ? 'Please wait…' : pwMode === 'signup' ? 'Create account' : 'Sign in'}
          </button>
          {rPw?.ok && <p role="status">{rPw.message}</p>}
          <button
            type="button"
            className="btn"
            onClick={() => setPwMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
          >
            {pwMode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
          </button>
        </form>
      ) : (
        <form action={actMagic} className="stack">
          {next && <input type="hidden" name="next" value={next} />}
          <Field id="email-magic" name="email" type="email" label="Work email" autoComplete="email" required error={rMagic && !rMagic.ok ? rMagic.message : undefined} />
          <button className="btn primary" disabled={pendingMagic}>{pendingMagic ? 'Sending…' : 'Email me a sign-in link'}</button>
          {rMagic?.ok && <p role="status">{rMagic.message}</p>}
        </form>
      )}
    </div>
  );
}
