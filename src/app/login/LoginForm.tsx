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
    <div className="stack" style={{ gap: 18 }}>
      {/* Segmented Tab Bar */}
      <div
        className="auth-tabs"
      >
        <button
          type="button"
          onClick={() => setTab('password')}
          className={`auth-tab${tab === 'password' ? ' is-active' : ''}`}
          aria-pressed={tab === 'password'}
        >
          Email & Password
        </button>
        <button
          type="button"
          onClick={() => setTab('magic')}
          className={`auth-tab${tab === 'magic' ? ' is-active' : ''}`}
          aria-pressed={tab === 'magic'}
        >
          Magic Link
        </button>
      </div>

      {tab === 'password' ? (
        <form action={actPw} className="stack" style={{ gap: 14 }}>
          {next && <input type="hidden" name="next" value={next} />}
          <input type="hidden" name="mode" value={pwMode} />
          <Field id="email" name="email" type="email" label="Work email" placeholder="you@company.com" autoComplete="email" required />
          <Field
            id="password"
            name="password"
            type="password"
            label="Password"
            placeholder="••••••••"
            autoComplete={pwMode === 'signup' ? 'new-password' : 'current-password'}
            required
            error={rPw && !rPw.ok ? rPw.message : undefined}
          />
          <button
            disabled={pendingPw}
            className="btn primary auth-submit"
          >
            {pendingPw ? 'Please wait…' : pwMode === 'signup' ? 'Create account' : 'Sign in'}
          </button>
          {rPw?.ok && (
            <p role="status" className="auth-status">
              {rPw.message}
            </p>
          )}
          <button
            type="button"
            onClick={() => setPwMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
            className="btn auth-submit"
          >
            {pwMode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
          </button>
        </form>
      ) : (
        <form action={actMagic} className="stack" style={{ gap: 14 }}>
          {next && <input type="hidden" name="next" value={next} />}
          <Field id="email-magic" name="email" type="email" label="Work email" placeholder="you@company.com" autoComplete="email" required error={rMagic && !rMagic.ok ? rMagic.message : undefined} />
          <button
            disabled={pendingMagic}
            className="btn primary auth-submit"
          >
            {pendingMagic ? 'Sending…' : 'Email me a sign-in link'}
          </button>
          {rMagic?.ok && (
            <p role="status" className="auth-status">
              {rMagic.message}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
