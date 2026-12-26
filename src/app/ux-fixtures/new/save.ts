'use server';
import type { FormState } from '../../../components/ui/ActionForm';
import { readOwnValues, LEAD_FIELD_SETS } from '../../../lib/crm/lead-details';
/** Sample only: checks the form like the real one and saves nothing. */
export async function saveSample(_: FormState, f: FormData): Promise<FormState> {
  const v = readOwnValues(Object.fromEntries(f.entries()), LEAD_FIELD_SETS[0]!.fields); if (!v.ok) return { error: v.error };
  return { ok: f.get('then') === 'new' ? `${f.get('firstName')} was saved. Add the next lead.` : 'Saved.' };
}
