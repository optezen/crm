'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseServer } from '../../lib/supabase/server';
import { ORG_COOKIE } from '../../lib/workspace/service';

export async function signOut() {
  await (await supabaseServer()).auth.signOut(); // revokes the session server-side and clears auth cookies
  (await cookies()).delete(ORG_COOKIE);
  redirect('/login');
}

export async function switchWorkspace(form: FormData) {
  const target = form.get('organizationId');
  if (typeof target !== 'string' || !/^[0-9a-f-]{36}$/i.test(target)) redirect('/account?switch=failed');
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/login');
  const membership = await db.from('organization_members').select('organization_id')
    .eq('organization_id', target).eq('user_id', user.id).maybeSingle();
  if (membership.error || !membership.data) redirect('/account?switch=failed');
  const published = await db.from('workspace_configuration_versions').select('organization_id')
    .eq('organization_id', target).eq('status', 'published').limit(1).maybeSingle();
  if (published.error || !published.data) redirect('/account?switch=failed');
  (await cookies()).set(ORG_COOKIE, membership.data.organization_id, {
    httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production'
  });
  redirect('/work');
}
