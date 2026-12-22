import { NextResponse, type NextRequest } from 'next/server';
import { supabaseConfigured, supabaseServer } from '../../../lib/supabase/server';
import { safeNext } from '../../../lib/ux/nav';
import { loginPath } from '../../../lib/auth/email';

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const code = params.get('code');
  const next = safeNext(params.get('next')) ?? '/work';
  const recovery = params.get('flow') === 'recovery';
  const go = (path: string) => NextResponse.redirect(new URL(path, req.url), {
    headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
  });
  if (code && supabaseConfigured()) {
    const { error } = await (await supabaseServer()).auth.exchangeCodeForSession(code);
    if (!error) return go(recovery ? '/auth/reset?next=' + encodeURIComponent(next) : next);
  }
  return go(loginPath(recovery ? 'forgot' : 'signin', next, true));
}
