'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';

export interface CadenceStep {
  day: number;
  channel: 'email' | 'whatsapp' | 'call_task' | 'sms';
  subject: string;
  body?: string;
}

export async function saveCadenceAction(input: {
  id: string | null;
  name: string;
  description?: string;
  stopOnStageChange: boolean;
  steps: CadenceStep[];
  enabled: boolean;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  if (s.role !== 'owner' && s.role !== 'admin') return { ok: false, error: 'Only owners and admins can manage cadences.' };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('cadence_save', {
    p_org: s.organizationId,
    p_id: input.id,
    p_name: input.name,
    p_description: input.description ?? '',
    p_stop_on_stage_change: input.stopOnStageChange,
    p_steps: input.steps,
    p_enabled: input.enabled,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/builder/cadences');
  return { ok: true, id: String(data) };
}
