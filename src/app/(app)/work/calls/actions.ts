'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';

export async function logCallAction(form: FormData) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return;
  const sb = await supabaseServer();
  await sb.rpc('call_log_create', {
    p_org: s.organizationId,
    p_phone: String(form.get('phone') ?? ''),
    p_direction: String(form.get('direction') ?? 'outbound'),
    p_outcome: String(form.get('outcome') ?? 'answered'),
    p_duration_sec: Number(form.get('duration_sec') ?? 0) || 0,
    p_notes: String(form.get('notes') ?? '') || null,
    p_lead_id: String(form.get('lead_id') ?? '') || null,
  });
  revalidatePath('/work/calls');
}
