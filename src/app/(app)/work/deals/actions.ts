'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { validateLeadConversion } from '../../../../lib/crm/validate';
import type { FormState } from '../../../../components/ui/ActionForm';

const DEAL_STAGES = ['Qualification', 'Discovery', 'Proposal', 'Negotiation', 'Closed Won'] as const;

export async function createDealAction(_: FormState, form: FormData): Promise<FormState> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { error: 'Your session has ended. Please sign in again.' };
  const title = String(form.get('title') ?? '').trim();
  const amountText = String(form.get('amount') ?? '').trim();
  const amount = amountText === '' ? 0 : Number(amountText);
  const stage = String(form.get('stage') ?? 'Qualification');
  const currency = String(form.get('currency') ?? 'INR').trim().toUpperCase();
  const accountId = String(form.get('account_id') ?? '').trim();
  const closeDate = String(form.get('expected_close_date') ?? '').trim();
  if (!title || title.length > 140) return { error: 'Enter a deal title up to 140 characters.' };
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999.99 || (amountText !== '' && !/^\d{1,12}(\.\d{1,2})?$/.test(amountText))) return { error: 'Enter a valid non-negative amount with at most two decimal places.' };
  if (!DEAL_STAGES.includes(stage as typeof DEAL_STAGES[number])) return { error: 'Choose a valid deal stage.' };
  if (!/^[A-Z]{3}$/.test(currency)) return { error: 'Choose a valid 3-letter currency code.' };
  if (accountId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId)) return { error: 'Choose a valid account.' };
  if (closeDate) {
    const parsed = new Date(`${closeDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closeDate) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== closeDate) return { error: 'Choose a valid expected close date.' };
  }
  const sb = await supabaseServer();
  const { error } = await sb.rpc('deal_create', {
    p_org: s.organizationId,
    p_title: title,
    p_amount: amount,
    p_currency: currency,
    p_stage: stage,
    p_expected_close_date: closeDate || null,
    p_account_id: accountId || null,
  });
  if (error) {
    if (error.code === '22023' || error.code === '23503') return { error: error.code === '23503' ? 'Choose an account in this workspace.' : error.message };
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

export async function updateDealAction(_: FormState, form: FormData): Promise<FormState> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { error: 'Your session has ended. Please sign in again.' };
  const dealId = String(form.get('dealId') ?? '').trim();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(dealId)) return { error: 'Deal not found.' };
  const title = String(form.get('title') ?? '').trim();
  const amountText = String(form.get('amount') ?? '').trim();
  const amount = amountText === '' ? NaN : Number(amountText);
  const currency = String(form.get('currency') ?? '').trim().toUpperCase();
  const closeDate = String(form.get('expected_close_date') ?? '').trim();
  const accountRef = String(form.get('accountRef') ?? '').trim();
  const previousAccountId = String(form.get('previousAccountId') ?? '').trim();
  if (!title || title.length > 140) return { error: 'Enter a deal title up to 140 characters.' };
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999.99 || !/^\d{1,12}(\.\d{1,2})?$/.test(amountText)) return { error: 'Enter a non-negative amount with at most two decimal places.' };
  if (!/^[A-Z]{3}$/.test(currency)) return { error: 'Enter a 3-letter currency code.' };
  if (accountRef && !uuid.test(accountRef)) return { error: 'Choose a valid account.' };
  if (closeDate) {
    const parsed = new Date(`${closeDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closeDate) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== closeDate) return { error: 'Choose a valid expected close date.' };
  }
  const sb = await supabaseServer();
  const { error } = await sb.rpc('deal_update', {
    p_org: s.organizationId,
    p_deal_id: dealId,
    p_title: title,
    p_amount: amount,
    p_currency: currency,
    p_expected_close_date: closeDate || null,
    p_account_id: accountRef || null,
  });
  if (error) {
    if (error.code === '22023' || error.code === 'P0002') return { error: error.message };
    if (error.code === '42501') return { error: 'You do not have permission to edit this deal.' };
    if (error.code === '23503') return { error: 'Choose an account in this workspace.' };
    return { error: 'Could not save this deal. Please try again.' };
  }
  revalidatePath('/work/deals');
  revalidatePath(`/work/deals/${dealId}`);
  revalidatePath('/work/accounts');
  if (previousAccountId) revalidatePath(`/work/accounts/${previousAccountId}`);
  if (accountRef) revalidatePath(`/work/accounts/${accountRef}`);
  return { ok: 'Deal saved.' };
}

/** Native server-bound form adapter for the deal detail page. */
export async function updateDealFormAction(form: FormData): Promise<never> {
  const dealId = String(form.get('dealId') ?? '').trim();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(dealId)) redirect('/work/deals?saveError=Deal%20not%20found.');
  const result = await updateDealAction(null, form);
  if (result?.error) redirect(`/work/deals/${dealId}?saveError=${encodeURIComponent(result.error)}`);
  redirect(`/work/deals/${dealId}?saved=1`);
}

export async function convertLeadAction(input: unknown): Promise<{ ok: true; dealId: string; accountId: string | null; status: 'ok' | 'already_converted' } | { ok: false; error: string }> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Enter valid lead conversion details.' };
  const validated = validateLeadConversion(input as Record<string, unknown>);
  if (!validated.ok) return { ok: false, error: validated.error };
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('crm_convert_lead', {
    p_org: s.organizationId,
    p_lead_id: validated.value.leadId,
    p_account_name: validated.value.accountName,
    p_deal_title: validated.value.dealTitle,
    p_deal_amount: validated.value.dealAmount,
  });
  if (error) {
    if (error.code === '42501') return { ok: false, error: 'You do not have permission to convert this lead.' };
    if (error.code === 'P0002') return { ok: false, error: 'Lead not found in this workspace.' };
    if (error.code === '22023') return { ok: false, error: error.message };
    return { ok: false, error: 'Could not convert this lead. Please try again.' };
  }
  const result = data && typeof data === 'object' ? data as Record<string, unknown> : null;
  const dealId = typeof result?.deal_id === 'string' ? result.deal_id : '';
  const accountId = typeof result?.account_id === 'string' ? result.account_id : null;
  const status = result?.status;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dealId) || (accountId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId)) || (status !== 'ok' && status !== 'already_converted')) {
    return { ok: false, error: 'The lead conversion completed, but its deal could not be confirmed. Refresh the lead and try again.' };
  }
  revalidatePath('/work/deals');
  revalidatePath(`/work/deals/${dealId}`);
  revalidatePath('/work/accounts');
  if (accountId) revalidatePath(`/work/accounts/${accountId}`);
  revalidatePath(`/work/leads/${validated.value.leadId}`);
  return { ok: true, dealId, accountId, status };
}
