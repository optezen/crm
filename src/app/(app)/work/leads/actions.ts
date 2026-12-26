'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCrmContext } from '../../../../lib/crm/context';
import * as crm from '../../../../lib/crm/service';
import { leadsFromCsv, sheetCsvUrl } from '../../../../lib/crm/csv';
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
  const raw = body(f); if (!('fullName' in raw)) raw.fullName = `${str(f, 'firstName')} ${str(f, 'lastName')}`;
  const r = await crm.saveLead(c, null, raw); if (!r.ok) return { error: r.error };
  revalidatePath('/work', 'layout');
  if (str(f, 'then') === 'new') return { ok: `${String(raw.fullName).trim()} was saved. Add the next lead.` };
  redirect(`/work/leads/${r.value.id}`);
}
/** One value from the lead page. The owner goes through assigning, which has its own rules. */
export async function saveLeadFieldAction(leadId: string, name: string, value: string): Promise<FormState> {
  if (typeof name !== 'string' || typeof value !== 'string') return { error: 'That could not be saved.' };
  return run(new FormData(), 'Saved.', c => name === 'assignedTo' ? crm.assignLead(c, leadId, value || null) : crm.saveLeadField(c, leadId, name, value));
}
export async function cloneLeadAction(leadId: string): Promise<FormState> {
  const c = await getCrmContext(); if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const r = await crm.cloneLead(c, leadId); if (!r.ok) return { error: r.error };
  revalidatePath('/work', 'layout');
  redirect(`/work/leads/${r.value.id}`);
}
export async function deleteLeadAction(leadId: string): Promise<FormState> {
  const c = await getCrmContext(); if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const r = await crm.deleteLead(c, leadId); if (!r.ok) return { error: r.error };
  revalidatePath('/work', 'layout');
  redirect('/work/leads');
}
export const logCallAction = async (_: FormState, f: FormData) => run(f, 'Call saved.', c => crm.logLeadCall(c, str(f, 'leadId'), body(f)));
export const updateLeadAction = async (_: FormState, f: FormData) => run(f, 'Saved.', c => crm.saveLead(c, str(f, 'leadId'), body(f)));
export const setStageAction = async (_: FormState, f: FormData) => run(f, 'Stage updated.', c => crm.setStage(c, str(f, 'leadId'), f.get('stage')));
export const assignAction = async (_: FormState, f: FormData) => run(f, 'Assignment updated.', c => crm.assignLead(c, str(f, 'leadId'), str(f, 'assigneeId') || null));
export const addNoteAction = async (_: FormState, f: FormData) => run(f, 'Note added.', c => crm.addNote(c, str(f, 'leadId'), f.get('note')));
export const createTaskAction = async (_: FormState, f: FormData) => run(f, 'To-do added.', c => crm.createTask(c, body(f)));
export const completeTaskAction = async (_: FormState, f: FormData) => run(f, 'To-do finished.', c => crm.completeTask(c, str(f, 'taskId'), f.get('outcome')));
export const setConsentAction = async (_: FormState, f: FormData) => run(f, 'Consent saved.', c => setConsent(c, str(f, 'contactId'), f.get('status'), f.get('note'), f.get('confirm') === 'on'));

const MAX_IMPORT_CHARS = 2_000_000;
/** Reads a Google Sheet that is open to "anyone with the link". Only docs.google.com is contacted, and only signed-in members can ask. */
export async function readSheetAction(link: string): Promise<{ ok: true; csv: string } | { ok: false; error: string }> {
  if (!(await getCrmContext())) return { ok: false, error: 'Your session has ended. Please sign in again.' };
  const url = typeof link === 'string' ? sheetCsvUrl(link) : null; if (!url) return { ok: false, error: 'Paste the link of a Google Sheet (it starts with https://docs.google.com/spreadsheets).' };
  const closed = 'Google did not let us read this sheet. In the sheet press Share, set "Anyone with the link" to Viewer, then try again.';
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: 'no-store' });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('text/csv')) return { ok: false, error: closed };
    const csv = await r.text(); return csv.length > MAX_IMPORT_CHARS ? { ok: false, error: 'That sheet is too large (2 MB maximum).' } : { ok: true, csv };
  } catch { return { ok: false, error: 'The sheet could not be read just now. Please try again.' }; }
}

/** Bulk import: every row goes through the same createLead path as the form (validation, dedupe, RLS, activity log, automation events). 10 at a time. */
export async function importLeadsAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext(); if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const file = f.get('file'), typed = f.get('csv');
  if (typeof typed !== 'string' && (!(file instanceof File) || file.size === 0)) return { error: 'Choose a CSV file.' };
  const text = typeof typed === 'string' ? typed : await (file as File).text();
  if (text.length > MAX_IMPORT_CHARS) return { error: 'That file is too large (2 MB maximum).' };
  let mapping: string[] | undefined; const m = str(f, 'mapping');
  if (m) { try { const x: unknown = JSON.parse(m); if (Array.isArray(x) && x.every(y => typeof y === 'string')) mapping = x; } catch { /* handled below */ } if (!mapping) return { error: 'Match the columns again, then import.' }; }
  const p = leadsFromCsv(text, mapping ? { mapping, stages: c.stages } : {}); if (!p.ok) return { error: p.error };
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
