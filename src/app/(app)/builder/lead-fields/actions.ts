'use server';
import { revalidatePath } from 'next/cache';
import { getCrmContext } from '../../../../lib/crm/context';
import { validateOwnFields, type OwnField } from '../../../../lib/crm/lead-details';
import { canBuild } from '../../../../lib/workspace/resolve';

/** Saves the business's own lead fields. The database checks the role and the fields again, and refuses to drop a field that leads already use. */
export async function saveLeadFields(raw: OwnField[]): Promise<{ ok: true; fields: OwnField[] } | { ok: false; error: string }> {
  const c = await getCrmContext(); if (!c) return { ok: false, error: 'Your session has ended. Please sign in again.' };
  if (!canBuild(c.role)) return { ok: false, error: 'Only owners and admins can change the lead fields.' };
  const v = validateOwnFields(raw); if (!v.ok) return v;
  const { error } = await c.db.rpc('lead_fields_save', { p_org: c.organizationId, p_fields: v.value });
  if (error) return { ok: false, error: ['22023', '42501'].includes(error.code) ? error.message : error.code === 'PGRST202' ? 'This needs the latest database update (0061).' : 'Could not save. Please try again.' };
  revalidatePath('/work', 'layout'); revalidatePath('/builder/lead-fields');
  return { ok: true, fields: v.value };
}
