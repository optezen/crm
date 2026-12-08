'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';

export async function createAccountAction(form: FormData) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return;
  const sb = await supabaseServer();
  await sb.rpc('account_create', {
    p_org: s.organizationId,
    p_name: String(form.get('name') ?? ''),
    p_industry: String(form.get('industry') ?? '') || null,
    p_website: String(form.get('website') ?? '') || null,
    p_phone: String(form.get('phone') ?? '') || null,
    p_notes: String(form.get('notes') ?? '') || null,
  });
  revalidatePath('/work/accounts');
}
