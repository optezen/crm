'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { isUuid } from '../../../../lib/crm/validate';
import { LEAD_MACROS } from '../../../../lib/crm/macros';

export async function runLeadMacroAction(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Choose a valid lead action.' };
  const raw = input as Record<string, unknown>;
  const leadId = typeof raw.leadId === 'string' ? raw.leadId.trim() : '';
  if (!isUuid(leadId)) return { ok: false, error: 'Lead not found.' };
  const macroName = typeof raw.macroName === 'string' ? raw.macroName : '';
  const macro = LEAD_MACROS.find(item => item.name === macroName);
  if (!macro) return { ok: false, error: 'Choose a valid lead action.' };
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { error } = await sb.rpc('crm_run_macro', {
    p_org: s.organizationId,
    p_lead_id: leadId,
    p_macro_name: macro.name,
    p_note: macro.note,
    p_task_title: macro.taskTitle,
    p_task_due_days: macro.taskDueDays,
    p_new_stage: null,
  });
  if (error) {
    if (error.code === '42501') return { ok: false, error: 'You do not have permission to use this action on that lead.' };
    if (error.code === 'P0002') return { ok: false, error: 'Lead not found.' };
    if (error.code === '22023') return { ok: false, error: error.message };
    return { ok: false, error: 'Could not run the lead action. Please try again.' };
  }
  revalidatePath(`/work/leads/${leadId}`);
  revalidatePath('/work/leads');
  return { ok: true };
}
