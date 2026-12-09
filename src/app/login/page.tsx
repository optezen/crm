import { supabaseConfigured } from '../../lib/supabase/server';
import { SetupNotice } from '../../components/SetupNotice';
import { LoginForm } from './LoginForm';
import { safeNext } from '../../lib/ux/nav';

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
        background: '#f6f5fc',
      }}
    >
      {/* Left Brand Panel — Deep Indigo */}
      <section
        style={{
          background: 'linear-gradient(155deg, #2b1b68 0%, #1e114d 60%, #312e81 100%)',
          color: '#ffffff',
          padding: '56px 48px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 32,
        }}
      >
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #6366f1, #a855f7)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: 18,
                boxShadow: '0 6px 18px rgba(99,102,241,0.45)',
              }}
            >
              O
            </span>
            <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>Optezen</span>
          </div>

          <h1 style={{ fontSize: 36, fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.03em', margin: '40px 0 14px', color: '#ffffff' }}>
            Your AI-native CRM, built around how your team actually works.
          </h1>
          <p style={{ color: '#c4b5fd', fontSize: 15, lineHeight: 1.6, maxWidth: 440, margin: 0 }}>
            Describe your business in one paragraph and launch tailored pipelines, Process Blueprints, automated follow-ups, and live revenue dashboards in seconds.
          </p>
        </div>

        <div className="stack" style={{ gap: 12, maxWidth: 420 }}>
          {[
            ['AI Workspace Architect', 'Auto-build modules, stages & blueprints from plain English'],
            ['Guided Process Blueprints', 'Enforce Before / During / After rules with zero friction'],
            ['Deals, Cadences & Macros', 'Weighted forecasting, 1-click macros & automated sequences'],
          ].map(([title, desc]) => (
            <div
              key={title}
              style={{
                background: 'rgba(255,255,255,0.07)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 12,
                padding: '12px 16px',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13.5, color: '#ffffff' }}>{title}</div>
              <div style={{ fontSize: 12.5, color: '#c4b5fd', marginTop: 2 }}>{desc}</div>
            </div>
          ))}
        </div>

        <div style={{ fontSize: 12, color: '#a5b4fc' }}>Optezen CRM · Enterprise Multi-Tenant Workspace</div>
      </section>

      {/* Right Auth Card — Crisp White on Soft Lavender */}
      <section
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '40px 24px',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 420,
            background: '#ffffff',
            border: '1px solid #e9e5f8',
            borderRadius: 20,
            padding: '36px 32px',
            boxShadow: '0 12px 36px rgba(43, 27, 104, 0.08)',
          }}
          className="stack"
        >
          <div>
            <span
              style={{
                display: 'inline-block',
                padding: '4px 10px',
                borderRadius: 999,
                background: '#ede9fe',
                color: '#4c1d95',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              Workspace Sign In
            </span>
            <h2 style={{ fontSize: 26, fontWeight: 800, color: '#1e1b4b', margin: '12px 0 6px', letterSpacing: '-0.02em' }}>
              Sign in to Optezen
            </h2>
            <p style={{ color: '#64748b', fontSize: 14, margin: 0 }}>
              {next?.startsWith('/invite/')
                ? 'Sign in with the email address you were invited at to join your team.'
                : 'Enter your work credentials to continue.'}
            </p>
          </div>

          {supabaseConfigured() ? <LoginForm next={next} /> : <SetupNotice />}
        </div>
      </section>
    </main>
  );
}

export const dynamic = 'force-dynamic';
