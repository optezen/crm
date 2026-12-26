'use server';

import { revalidatePath } from 'next/cache';
import { getCrmContext } from '../../../../lib/crm/context';
import { normalizeLeadLayout, type LeadPageLayout } from '../../../../lib/crm/lead-layout';

export async function saveLeadLayoutAction(
  rawLayout: LeadPageLayout,
): Promise<{ ok: true; layout: LeadPageLayout } | { ok: false; error: string }> {
  const ctx = await getCrmContext();
  if (!ctx) return { ok: false, error: 'Sign in to save your layout.' };

  const clean = normalizeLeadLayout(rawLayout);
  const { error } = await ctx.db.rpc('save_user_page_layout', {
    p_org: ctx.organizationId,
    p_page_key: 'lead_detail',
    p_layout: clean,
  });

  if (error) {
    return { ok: false, error: error.message || 'Could not save layout.' };
  }

  revalidatePath('/work/leads/[id]', 'page');
  return { ok: true, layout: clean };
}
