import { supabaseConfigured } from '../../lib/supabase/server';
import { SetupNotice } from '../../components/SetupNotice';
import { LoginForm } from './LoginForm';
import { safeNext } from '../../lib/ux/nav';
import type { Mode } from '../../lib/auth/email';

export const metadata = { title: 'Account access' };
const titles = { signin: 'Sign in', signup: 'Create your account', magic: 'Sign in by email', forgot: 'Reset your password', resend: 'Confirm your email' };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; mode?: string; expired?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const mode: Mode = typeof sp.mode === 'string' && Object.hasOwn(titles, sp.mode) ? sp.mode as Mode : 'signin';
  return <main className="auth"><div className="auth-box">
    <div className="auth-brand"><span className="mark" aria-hidden="true">O</span>Optezen CRM</div>
    <section className="auth-card">
      <div><h1>{titles[mode]}</h1>
        {sp.expired === '1' && <p role="alert" className="err">This link expired or was opened in a different browser. Request a new link and open it here.</p>}
        {next?.startsWith('/invite/') ? <p className="muted">Use the email address your invitation was sent to.</p>
          : mode === 'signup' && <p className="muted">Confirm your email, then describe your business to create your dashboard.</p>}
      </div>
      {supabaseConfigured() ? <LoginForm key={mode} mode={mode} next={next} /> : <SetupNotice />}
    </section>
  </div></main>;
}

export const dynamic = 'force-dynamic';
