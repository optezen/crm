'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';

export async function runLeadMacroAction(input: {
  leadId: string;
  macroName: string;
  note?: string;
  taskTitle?: string;
  taskDueDays?: number;
  newStage?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { error } = await sb.rpc('crm_run_macro', {
    p_org: s.organizationId,
    p_lead_id: input.leadId,
    p_macro_name: input.macroName,
    p_note: input.note ?? null,
    p_task_title: input.taskTitle ?? null,
    p_task_due_days: input.taskDueDays ?? 1,
    p_new_stage: input.newStage ?? null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/work/leads/${input.leadId}`);
  revalidatePath('/work/leads');
  return { ok: true };
}
