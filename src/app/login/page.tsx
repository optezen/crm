import { supabaseConfigured } from '../../lib/supabase/server';
import { SetupNotice } from '../../components/SetupNotice';
import { LoginForm } from './LoginForm';
import { safeNext } from '../../lib/ux/nav';

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);

  return (
    <main className="login-layout">
      {/* Left Brand Panel — Deep Indigo */}
      <section className="login-brand">
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <span className="login-mark">
              O
            </span>
            <span className="login-wordmark">Optezen</span>
          </div>

          <h1 className="login-headline">
            Your AI-native CRM, built around how your team actually works.
          </h1>
          <p className="login-description">
            Describe your business in one paragraph and launch tailored pipelines, Process Blueprints, automated follow-ups, and live revenue dashboards in seconds.
          </p>
        </div>

        <div className="login-features">
          {[
            ['AI Workspace Architect', 'Auto-build modules, stages & blueprints from plain English'],
            ['Guided Process Blueprints', 'Enforce Before / During / After rules with zero friction'],
            ['Deals, Cadences & Macros', 'Weighted forecasting, 1-click macros & automated sequences'],
          ].map(([title, desc]) => (
            <div key={title} className="login-feature">
              <div className="login-feature-title">{title}</div>
              <div className="login-feature-description">{desc}</div>
            </div>
          ))}
        </div>

        <div className="login-footnote">Optezen CRM · Team workspace</div>
      </section>

      {/* Right Auth Card — Crisp White on Soft Lavender */}
      <section className="login-form-side">
        <div className="login-card stack">
          <div>
            <span className="login-label">
              Workspace Sign In
            </span>
            <h2 className="login-title">
              Sign in to Optezen
            </h2>
            <p className="login-instruction">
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
