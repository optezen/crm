'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';

export async function createDealAction(form: FormData) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return;
  const sb = await supabaseServer();
  await sb.rpc('deal_create', {
    p_org: s.organizationId,
    p_title: String(form.get('title') ?? ''),
    p_amount: Number(form.get('amount') ?? 0) || 0,
    p_currency: String(form.get('currency') ?? 'INR') || 'INR',
    p_stage: String(form.get('stage') ?? 'Qualification'),
    p_expected_close_date: String(form.get('expected_close_date') ?? '') || null,
  });
  revalidatePath('/work/deals');
}

export async function moveDealStageAction(dealId: string, stage: string) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return;
  const sb = await supabaseServer();
  await sb.rpc('deal_set_stage', { p_org: s.organizationId, p_deal_id: dealId, p_stage: stage });
  revalidatePath('/work/deals');
}

export async function convertLeadAction(input: {
  leadId: string;
  accountName: string;
  dealTitle: string;
  dealAmount: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { error } = await sb.rpc('crm_convert_lead', {
    p_org: s.organizationId,
    p_lead_id: input.leadId,
    p_account_name: input.accountName,
    p_deal_title: input.dealTitle,
    p_deal_amount: input.dealAmount,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/work/deals');
  revalidatePath('/work/accounts');
  revalidatePath(`/work/leads/${input.leadId}`);
  return { ok: true };
}
