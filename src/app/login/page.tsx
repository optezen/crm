import { supabaseConfigured } from '../../lib/supabase/server';
import { SetupNotice } from '../../components/SetupNotice';
import { LoginForm } from './LoginForm';
import { safeNext } from '../../lib/ux/nav';

export const metadata = { title: 'Sign in' };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  return <main className="auth"><div className="auth-box">
    <div className="auth-brand"><span className="mark" aria-hidden="true">O</span>Optezen CRM</div>
    <section className="auth-card">
      <div><h1>Sign in</h1>{next?.startsWith('/invite/') && <p className="muted">Use the email address your invitation was sent to.</p>}</div>
      {supabaseConfigured() ? <LoginForm next={next} /> : <SetupNotice />}
    </section>
  </div></main>;
}

export const dynamic = 'force-dynamic';
