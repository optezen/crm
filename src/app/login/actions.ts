'use server';

import { redirect } from 'next/navigation';
import { supabaseConfigured, supabaseServer } from '../../lib/supabase/server';
import { emailAccount, changePassword, type AuthResult } from '../../lib/auth/email';

async function submit(form: FormData, reset: boolean): Promise<AuthResult> {
  if (!supabaseConfigured()) return { ok: false, message: 'Sign-in is unavailable.' };
  const { auth } = await supabaseServer();
  const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : undefined);
  const result = await (reset ? changePassword(auth, form) : emailAccount(auth, form, site))
    .catch(() => ({ ok: false, message: 'Connection interrupted. Please try again.' } as AuthResult));
  if (result.destination) redirect(result.destination);
  return result;
}

export async function signIn(_: unknown, form: FormData) { return submit(form, false); }
export async function resetPassword(_: unknown, form: FormData) { return submit(form, true); }
