'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseConfigured, supabaseServer } from '../../lib/supabase/server';
import { safeNext } from '../../lib/ux/nav';

export async function sendLink(_: unknown, form: FormData): Promise<{ message: string; ok: boolean }> {
  const email = String(form.get('email') ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: 'Enter a valid email address.' };
  if (!supabaseConfigured()) return { ok: false, message: 'Supabase is not configured.' };
  const origin = process.env.NEXT_PUBLIC_SITE_URL || (await headers()).get('origin');
  if (!origin) return { ok: false, message: 'Site URL is unknown. Set NEXT_PUBLIC_SITE_URL.' };
  const { error } = await (await supabaseServer()).auth.signInWithOtp({ email, options: { emailRedirectTo: `${origin}/auth/callback${safeNext(form.get('next')) ? `?next=${encodeURIComponent(safeNext(form.get('next'))!)}` : ''}` } });
  return error ? { ok: false, message: error.message } : { ok: true, message: 'Check your email for a sign-in link.' };
}

export async function signInWithPassword(_: unknown, form: FormData): Promise<{ message: string; ok: boolean }> {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const mode = String(form.get('mode') ?? 'signin');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: 'Enter a valid email address.' };
  if (password.length < 6) return { ok: false, message: 'Password must be at least 6 characters.' };
  if (!supabaseConfigured()) return { ok: false, message: 'Supabase is not configured.' };

  const sb = await supabaseServer();
  const next = safeNext(form.get('next')) || '/work';

  if (mode === 'signup') {
    const origin = process.env.NEXT_PUBLIC_SITE_URL || (await headers()).get('origin');
    if (!origin) return { ok: false, message: 'Site URL is unknown. Set NEXT_PUBLIC_SITE_URL.' };
    const callbackUrl = new URL('/auth/callback', origin);
    callbackUrl.searchParams.set('next', next);
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: callbackUrl.toString() },
    });
    if (error) return { ok: false, message: error.message };
    if (data.session) redirect(next);
    return { ok: true, message: 'Account created. Check your email to confirm, or sign in if confirmation is off.' };
  }

  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, message: error.message };
  redirect(next);
}
