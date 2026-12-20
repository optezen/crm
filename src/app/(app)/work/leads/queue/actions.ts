'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../../lib/workspace/service';

export async function logQueueOutcomeAction(input: {
  leadId: string;
  outcome: 'answered' | 'no_answer' | 'voicemail' | 'busy' | 'wrong_number' | 'meeting_booked';
  nextStage: string;
  notes?: string;
  followupDays?: number | null;
}): Promise<{ ok: true; stage?: string } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('lead_queue_log_outcome', {
    p_org: s.organizationId,
    p_lead_id: input.leadId,
    p_outcome: input.outcome,
    p_next_stage: input.nextStage,
    p_notes: input.notes ?? null,
    p_followup_days: input.followupDays ?? null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/work/leads/queue');
  revalidatePath('/work/leads');
  revalidatePath('/work/calls');
  const stage = (data as { stage?: string } | null)?.stage;
  return { ok: true, stage };
}
