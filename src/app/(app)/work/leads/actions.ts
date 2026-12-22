'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCrmContext } from '../../../../lib/crm/context';
import * as crm from '../../../../lib/crm/service';
import { leadsFromCsv } from '../../../../lib/crm/csv';
import { setConsent } from '../../../../lib/crm/consent';
import type { Result } from '../../../../lib/crm/types';
import type { FormState } from '../../../../components/ui/ActionForm';

const body = (f: FormData) => Object.fromEntries(f.entries());
const str = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string) : '');
// The organization is never read from the form: getCrmContext() derives it from the signed-in user's membership.
async function run(f: FormData, ok: string, fn: (c: NonNullable<Awaited<ReturnType<typeof getCrmContext>>>) => Promise<Result<unknown>>): Promise<FormState> {
  const c = await getCrmContext(); if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const r = await fn(c); if (!r.ok) return { error: r.error };
  revalidatePath('/work', 'layout');
  return { ok };
}

export async function createLeadAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext(); if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const r = await crm.createLead(c, body(f)); if (!r.ok) return { error: r.error };
  revalidatePath('/work', 'layout');
  redirect(`/work/leads/${r.value.id}`);
}
export const updateLeadAction = async (_: FormState, f: FormData) => run(f, 'Saved.', c => crm.updateLead(c, str(f, 'leadId'), body(f)));
export const setStageAction = async (_: FormState, f: FormData) => run(f, 'Stage updated.', c => crm.setStage(c, str(f, 'leadId'), f.get('stage')));
export const assignAction = async (_: FormState, f: FormData) => run(f, 'Assignment updated.', c => crm.assignLead(c, str(f, 'leadId'), str(f, 'assigneeId') || null));
export const addNoteAction = async (_: FormState, f: FormData) => run(f, 'Note added.', c => crm.addNote(c, str(f, 'leadId'), f.get('note')));
export const createTaskAction = async (_: FormState, f: FormData) => run(f, 'To-do added.', c => crm.createTask(c, body(f)));
export const completeTaskAction = async (_: FormState, f: FormData) => run(f, 'To-do finished.', c => crm.completeTask(c, str(f, 'taskId'), f.get('outcome')));
export const setConsentAction = async (_: FormState, f: FormData) => run(f, 'Consent saved.', c => setConsent(c, str(f, 'contactId'), f.get('status'), f.get('note'), f.get('confirm') === 'on'));

/** Bulk import: every row goes through the same createLead path as the form (validation, dedupe, RLS, activity log, automation events). 10 at a time. */
export async function importLeadsAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext(); if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const file = f.get('file'); if (!(file instanceof File) || file.size === 0) return { error: 'Choose a CSV file.' };
  if (file.size > 2_000_000) return { error: 'That file is too large (2 MB maximum).' };
  const p = leadsFromCsv(await file.text()); if (!p.ok) return { error: p.error };
  let created = 0; const failed: string[] = [];
  for (let i = 0; i < p.rows.length; i += 10) await Promise.all(p.rows.slice(i, i + 10).map(async r => {
    const x = await crm.createLead(c, r.data); if (x.ok) created++; else failed.push(`row ${r.line}: ${x.error}`);
  }));
  revalidatePath('/work', 'layout');
  if (created === 0) return { error: `No leads were imported. ${failed.slice(0, 5).join(' · ')}` };
  return { ok: `Imported ${created} lead${created === 1 ? '' : 's'}.${failed.length ? ` ${failed.length} skipped (${failed.sort().slice(0, 5).join(' · ')}${failed.length > 5 ? ' …' : ''}).` : ''}` };
}

/** Bulk or in-place change on up to 100 leads from the list. Each lead goes through the same RPC as the detail page (permissions, activity log, events), 10 at a time. */
export async function bulkLeadsAction(
  ids: string[],
  op: { stage?: string; assignee?: string | null; tag?: string; removeTag?: string; source?: string; delete?: boolean }
): Promise<FormState> {
  const c = await getCrmContext(); if (!c) return { error: 'Your session has ended. Please sign in again.' };
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) return { error: 'Select between 1 and 100 leads.' };
  let done = 0; const bad: string[] = [];

  if (op.delete) {
    for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map(async id => {
      const { error } = await c.db.rpc('crm_delete_lead', { p_org: c.organizationId, p_lead: id });
      if (!error) done++; else bad.push(error.message);
    }));
    revalidatePath('/work', 'layout');
    if (done === 0) return { error: bad[0] ?? 'No leads deleted.' };
    return { ok: `${done} lead${done === 1 ? '' : 's'} deleted.${bad.length ? ` ${bad.length} skipped: ${bad[0]}` : ''}` };
  }

  if (op.source) {
    for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map(async id => {
      const { error } = await c.db.rpc('crm_set_lead_source', { p_org: c.organizationId, p_lead: id, p_source: op.source });
      if (!error) done++; else bad.push(error.message);
    }));
    revalidatePath('/work', 'layout');
    if (done === 0) return { error: bad[0] ?? 'Nothing changed.' };
    return { ok: `${done} lead${done === 1 ? '' : 's'} updated.${bad.length ? ` ${bad.length} could not be changed: ${bad[0]}` : ''}` };
  }

  // adding/removing a tag keeps each lead's other tags, so read them first
  const tag = typeof (op.tag ?? op.removeTag) === 'string' ? (op.tag ?? op.removeTag)!.trim().replace(/\s+/g, ' ') : '';
  if ((op.tag !== undefined || op.removeTag !== undefined) && (!tag || tag.length > 30)) return { error: 'Enter a tag of up to 30 characters.' };
  const current = new Map<string, string[]>();
  if (tag) for (const l of (await c.db.from('crm_lead_list').select('id, tags').eq('organization_id', c.organizationId).in('id', ids)).data ?? []) current.set(l.id, l.tags ?? []);
  for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map(async id => {
    const r = op.removeTag
      ? await crm.setTags(c, id, (current.get(id) ?? []).filter(t => t.toLowerCase() !== tag.toLowerCase()))
      : tag ? await crm.setTags(c, id, [...(current.get(id) ?? []), tag])
        : op.stage !== undefined ? await crm.setStage(c, id, op.stage)
          : await crm.assignLead(c, id, op.assignee ?? null);
    if (r.ok) done++; else bad.push(r.error);
  }));
  revalidatePath('/work', 'layout');
  if (done === 0) return { error: bad[0] ?? 'Nothing changed.' };
  return { ok: `${done} lead${done === 1 ? '' : 's'} updated.${bad.length ? ` ${bad.length} could not be changed: ${bad[0]}` : ''}` };
}

/** Saves the tags typed on the lead page (comma separated). */
export async function setTagsAction(_: FormState, f: FormData): Promise<FormState> { return run(f, 'Tags saved.', c => crm.setTags(c, str(f, 'leadId'), str(f, 'tags'))); }
