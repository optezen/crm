'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import type { FormState } from '../../../../components/ui/ActionForm';

const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
function accountInput(form: FormData) {
  return {
    name: field(form, 'name'), industry: field(form, 'industry'),
    website: field(form, 'website'), phone: field(form, 'phone'), notes: field(form, 'notes'),
  };
}
function validateAccount(input: ReturnType<typeof accountInput>): string | null {
  if (!input.name || input.name.length > 120) return 'Enter an account name up to 120 characters.';
  if (input.industry.length > 80) return 'Industry must be 80 characters or fewer.';
  if (input.website.length > 200) return 'Website must be 200 characters or fewer.';
  if (input.phone.length > 40) return 'Phone must be 40 characters or fewer.';
  if (input.notes.length > 2000) return 'Notes must be 2000 characters or fewer.';
  return null;
}
function dbMessage(error: { code?: string; message: string }) {
  if (error.code === '22023' || error.code === 'P0002') return error.message;
  if (error.code === '42501') return 'You do not have permission to make this change.';
  return 'Could not save this account. Please try again.';
}

export async function createAccountAction(_: FormState, form: FormData): Promise<FormState> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { error: 'Your session has ended. Please sign in again.' };
  const input = accountInput(form);
  const validation = validateAccount(input);
  if (validation) return { error: validation };
  const sb = await supabaseServer();
  const { error } = await sb.rpc('account_create', {
    p_org: s.organizationId, p_name: input.name,
    p_industry: input.industry || null, p_website: input.website || null,
    p_phone: input.phone || null, p_notes: input.notes || null,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath('/work/accounts');
  return { ok: 'Account created.' };
}

export async function updateAccountAction(_: FormState, form: FormData): Promise<FormState> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { error: 'Your session has ended. Please sign in again.' };
  const id = field(form, 'accountId');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return { error: 'Account not found.' };
  const input = accountInput(form);
  const validation = validateAccount(input);
  if (validation) return { error: validation };
  const sb = await supabaseServer();
  const { error } = await sb.rpc('account_update', {
    p_org: s.organizationId, p_account_id: id, p_name: input.name,
    p_industry: input.industry || null, p_website: input.website || null,
    p_phone: input.phone || null, p_notes: input.notes || null,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath('/work/accounts');
  revalidatePath(`/work/accounts/${id}`);
  return { ok: 'Account saved.' };
}
