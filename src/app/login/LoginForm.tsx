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
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 4,
          padding: 4,
          borderRadius: 12,
          background: '#f6f5fc',
          border: '1px solid #e9e5f8',
        }}
      >
        <button
          type="button"
          onClick={() => setTab('password')}
          style={{
            padding: '9px 12px',
            borderRadius: 9,
            border: 'none',
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
            background: tab === 'password' ? 'linear-gradient(135deg, #6366f1, #7c3aed)' : 'transparent',
            color: tab === 'password' ? '#ffffff' : '#475569',
            boxShadow: tab === 'password' ? '0 3px 10px rgba(99,102,241,0.3)' : 'none',
            transition: 'all 150ms ease',
          }}
        >
          Email & Password
        </button>
        <button
          type="button"
          onClick={() => setTab('magic')}
          style={{
            padding: '9px 12px',
            borderRadius: 9,
            border: 'none',
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
            background: tab === 'magic' ? 'linear-gradient(135deg, #6366f1, #7c3aed)' : 'transparent',
            color: tab === 'magic' ? '#ffffff' : '#475569',
            boxShadow: tab === 'magic' ? '0 3px 10px rgba(99,102,241,0.3)' : 'none',
            transition: 'all 150ms ease',
          }}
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
            style={{
              width: '100%',
              padding: '12px 16px',
              borderRadius: 11,
              border: 'none',
              background: 'linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: 14.5,
              cursor: pendingPw ? 'wait' : 'pointer',
              boxShadow: '0 6px 18px rgba(99, 102, 241, 0.32)',
            }}
          >
            {pendingPw ? 'Please wait…' : pwMode === 'signup' ? 'Create account' : 'Sign in'}
          </button>
          {rPw?.ok && (
            <p role="status" style={{ margin: 0, padding: '10px 12px', borderRadius: 10, background: '#d1fae5', color: '#065f46', fontSize: 13 }}>
              {rPw.message}
            </p>
          )}
          <button
            type="button"
            onClick={() => setPwMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
            style={{
              width: '100%',
              padding: '10px 14px',
              borderRadius: 10,
              border: '1px solid #ddd6fe',
              background: '#ffffff',
              color: '#4c1d95',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
            }}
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
            style={{
              width: '100%',
              padding: '12px 16px',
              borderRadius: 11,
              border: 'none',
              background: 'linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: 14.5,
              cursor: pendingMagic ? 'wait' : 'pointer',
              boxShadow: '0 6px 18px rgba(99, 102, 241, 0.32)',
            }}
          >
            {pendingMagic ? 'Sending…' : 'Email me a sign-in link'}
          </button>
          {rMagic?.ok && (
            <p role="status" style={{ margin: 0, padding: '10px 12px', borderRadius: 10, background: '#d1fae5', color: '#065f46', fontSize: 13 }}>
              {rMagic.message}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
