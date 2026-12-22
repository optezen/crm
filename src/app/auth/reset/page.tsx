import { redirect } from 'next/navigation';
import { supabaseConfigured, supabaseServer } from '../../../lib/supabase/server';
import { safeNext } from '../../../lib/ux/nav';
import { loginPath } from '../../../lib/auth/email';
import { LoginForm } from '../../login/LoginForm';

export const metadata = { title: 'Choose a new password' };

export default async function Reset({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (!supabaseConfigured() || !(await (await supabaseServer()).auth.getUser()).data.user) {
    redirect(loginPath('forgot', next, true));
  }
  return <main className="auth"><div className="auth-box">
    <div className="auth-brand">Optezen CRM</div>
    <section className="auth-card">
      <h1>Choose a new password</h1>
      <LoginForm mode="reset" next={next} />
    </section>
  </div></main>;
}
