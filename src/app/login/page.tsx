import { supabaseConfigured } from '../../lib/supabase/server';
import { SetupNotice } from '../../components/SetupNotice';
import { AuthFrame } from '../../components/ux/AuthFrame';
import { LoginForm } from './LoginForm';
import { safeNext } from '../../lib/ux/nav';
import { brandFromHost } from '../../lib/workspace/hostBrand';
import type { Mode } from '../../lib/auth/email';

export const metadata = { title: 'Account access' };
const titles = { signin: 'Sign in', signup: 'Create your account', magic: 'Sign in by email', forgot: 'Reset your password', resend: 'Confirm your email' };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; mode?: string; expired?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next), brand = await brandFromHost();
  const mode: Mode = typeof sp.mode === 'string' && Object.hasOwn(titles, sp.mode) ? sp.mode as Mode : 'signin';
  return <AuthFrame brand={brand}>
      <div><h1>{titles[mode]}</h1>
        {sp.expired === '1' && <p role="alert" className="err">{mode === 'signin' ? 'We couldn’t sign you in from that link. If you were confirming your email, it may already be confirmed: sign in with your password. Otherwise, request a new link and open it in this browser.' : 'This link expired or was opened in a different browser. Request a new link and open it here.'}</p>}
        {next?.startsWith('/invite/') ? <p className="muted">Use the email address your invitation was sent to.</p>
          : mode === 'signup' && <p className="muted">Create your account, then tell AI about your business to set up your entire CRM.</p>}
      </div>
      {supabaseConfigured() ? <LoginForm key={mode} mode={mode} next={next} /> : <SetupNotice />}
  </AuthFrame>;
}

export const dynamic = 'force-dynamic';
