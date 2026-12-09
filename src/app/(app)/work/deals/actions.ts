'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import type { FormState } from '../../../../components/ui/ActionForm';

const DEAL_STAGES = ['Qualification', 'Discovery', 'Proposal', 'Negotiation', 'Closed Won'] as const;

export async function createDealAction(_: FormState, form: FormData): Promise<FormState> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { error: 'Your session has ended. Please sign in again.' };
  const title = String(form.get('title') ?? '').trim();
  const amountText = String(form.get('amount') ?? '').trim();
  const amount = amountText === '' ? 0 : Number(amountText);
  const stage = String(form.get('stage') ?? 'Qualification');
  const closeDate = String(form.get('expected_close_date') ?? '').trim();
  if (!title || title.length > 140) return { error: 'Enter a deal title up to 140 characters.' };
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999.99 || (amountText !== '' && !/^\d{1,12}(\.\d{1,2})?$/.test(amountText))) return { error: 'Enter a valid non-negative amount with at most two decimal places.' };
  if (!DEAL_STAGES.includes(stage as typeof DEAL_STAGES[number])) return { error: 'Choose a valid deal stage.' };
  if (closeDate) {
    const parsed = new Date(`${closeDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closeDate) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== closeDate) return { error: 'Choose a valid expected close date.' };
  }
  const sb = await supabaseServer();
  const { error } = await sb.rpc('deal_create', {
    p_org: s.organizationId,
    p_title: title,
    p_amount: amount,
    p_currency: String(form.get('currency') ?? 'INR') || 'INR',
    p_stage: stage,
    p_expected_close_date: closeDate || null,
  });
  if (error) {
    if (error.code === '22023' || error.code === '23503') return { error: error.message };
    if (error.code === '42501') return { error: 'You do not have permission to create this deal.' };
    return { error: 'Could not create this deal. Please try again.' };
  }
  revalidatePath('/work/deals');
  return { ok: 'Deal created.' };
}

export async function moveDealStageAction(dealId: string, stage: string, lostReason?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Your session has ended. Please sign in again.' };
  const sb = await supabaseServer();
  const { error } = await sb.rpc('deal_set_stage', { p_org: s.organizationId, p_deal_id: dealId, p_stage: stage, p_lost_reason: lostReason ?? null });
  if (error) {
    if (error.code === '22023' || error.code === 'P0002') return { ok: false, error: error.message };
    if (error.code === '42501') return { ok: false, error: 'You do not have permission to update this deal.' };
    return { ok: false, error: 'Could not update this deal. Please try again.' };
  }
  revalidatePath('/work/deals');
  return { ok: true };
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
