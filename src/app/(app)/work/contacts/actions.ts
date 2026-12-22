'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCrmContext } from '../../../../lib/crm/context';
import type { FormState } from '../../../../components/ui/ActionForm';

const str = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string).trim() : '');
const parseTags = (raw: string) => raw.split(',').map(t => t.trim()).filter(Boolean).slice(0, 10);

export async function createContactAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const fullName = str(f, 'fullName');
  if (!fullName) return { error: 'Enter a contact name.' };
  const { data, error } = await c.db.rpc('crm_create_contact', {
    p_org: c.organizationId,
    p_full_name: fullName,
    p_phone: str(f, 'phone') || null,
    p_email: str(f, 'email') || null,
    p_secondary_phone: str(f, 'secondaryPhone') || null,
    p_title: str(f, 'title') || null,
    p_lead_source: str(f, 'leadSource') || null,
    p_account_id: str(f, 'accountId') || null,
    p_owner_id: str(f, 'ownerId') || null,
    p_mailing_city: str(f, 'mailingCity') || null,
    p_mailing_country: str(f, 'mailingCountry') || null,
    p_notes: str(f, 'notes') || null,
    p_tags: parseTags(str(f, 'tags')),
  });
  if (error) return { error: error.message };
  revalidatePath('/work/contacts', 'layout');
  redirect(`/work/contacts/${data as string}`);
}

export async function updateContactAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const contactId = str(f, 'contactId');
  const { error } = await c.db.rpc('crm_update_contact', {
    p_org: c.organizationId,
    p_contact: contactId,
    p_full_name: str(f, 'fullName'),
    p_phone: str(f, 'phone') || null,
    p_email: str(f, 'email') || null,
    p_secondary_phone: str(f, 'secondaryPhone') || null,
    p_title: str(f, 'title') || null,
    p_lead_source: str(f, 'leadSource') || null,
    p_account_id: str(f, 'accountId') || null,
    p_owner_id: str(f, 'ownerId') || null,
    p_mailing_city: str(f, 'mailingCity') || null,
    p_mailing_country: str(f, 'mailingCountry') || null,
    p_notes: str(f, 'notes') || null,
  });
  if (error) return { error: error.message };
  revalidatePath('/work/contacts', 'layout');
  revalidatePath(`/work/contacts/${contactId}`);
  return { ok: 'Contact saved.' };
}

export async function setContactTagsAction(_: FormState, f: FormData): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const contactId = str(f, 'contactId');
  const { error } = await c.db.rpc('crm_set_contact_tags', {
    p_org: c.organizationId,
    p_contact: contactId,
    p_tags: parseTags(str(f, 'tags')),
  });
  if (error) return { error: error.message };
  revalidatePath('/work/contacts', 'layout');
  revalidatePath(`/work/contacts/${contactId}`);
  return { ok: 'Tags saved.' };
}

export async function deleteContactAction(contactId: string): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const { error } = await c.db.rpc('crm_delete_contact', { p_org: c.organizationId, p_contact: contactId });
  if (error) return { error: error.message };
  revalidatePath('/work/contacts', 'layout');
  redirect('/work/contacts');
}

export async function bulkContactsAction(
  ids: string[],
  op: { tag?: string; removeTag?: string; delete?: boolean }
): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) return { error: 'Select between 1 and 100 contacts.' };

  let done = 0;
  const bad: string[] = [];

  if (op.delete) {
    for (let i = 0; i < ids.length; i += 10) {
      await Promise.all(ids.slice(i, i + 10).map(async id => {
        const { error } = await c.db.rpc('crm_delete_contact', { p_org: c.organizationId, p_contact: id });
        if (error) bad.push(error.message); else done++;
      }));
    }
    revalidatePath('/work/contacts', 'layout');
    if (done === 0) return { error: bad[0] ?? 'No contacts deleted.' };
    return { ok: `${done} contact${done === 1 ? '' : 's'} deleted.${bad.length ? ` ${bad.length} skipped: ${bad[0]}` : ''}` };
  }

  const tag = (op.tag ?? op.removeTag ?? '').trim().replace(/\s+/g, ' ');
  if (!tag || tag.length > 30) return { error: 'Enter a tag of up to 30 characters.' };

  const current = new Map<string, string[]>();
  const { data } = await c.db.from('crm_contact_list').select('id, tags').eq('organization_id', c.organizationId).in('id', ids);
  for (const row of data ?? []) current.set(row.id, (row.tags as string[] | null) ?? []);

  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(ids.slice(i, i + 10).map(async id => {
      const prev = current.get(id) ?? [];
      const next = op.removeTag ? prev.filter(t => t.toLowerCase() !== tag.toLowerCase()) : [...prev, tag];
      const { error } = await c.db.rpc('crm_set_contact_tags', { p_org: c.organizationId, p_contact: id, p_tags: next });
      if (error) bad.push(error.message); else done++;
    }));
  }
  revalidatePath('/work/contacts', 'layout');
  if (done === 0) return { error: bad[0] ?? 'Nothing changed.' };
  return { ok: `${done} contact${done === 1 ? '' : 's'} updated.${bad.length ? ` ${bad.length} skipped: ${bad[0]}` : ''}` };
}

export async function saveViewAction(module: 'leads' | 'contacts' | 'tasks', name: string, queryString: string, isShared: boolean): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const { error } = await c.db.rpc('crm_save_view', {
    p_org: c.organizationId,
    p_module: module,
    p_name: name,
    p_query: queryString,
    p_shared: isShared,
  });
  if (error) return { error: error.message };
  revalidatePath(module === 'tasks' ? '/tasks' : `/work/${module}`);
  return { ok: `Saved view "${name}".` };
}

export async function deleteViewAction(module: 'leads' | 'contacts' | 'tasks', viewId: string): Promise<FormState> {
  const c = await getCrmContext();
  if (!c) return { error: 'Your session has ended. Please sign in again.' };
  const { error } = await c.db.rpc('crm_delete_view', { p_org: c.organizationId, p_view: viewId });
  if (error) return { error: error.message };
  revalidatePath(module === 'tasks' ? '/tasks' : `/work/${module}`);
  return { ok: 'View removed.' };
}
