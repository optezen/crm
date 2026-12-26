import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext } from '../../../../../lib/crm/context';
import { listMembers } from '../../../../../lib/crm/service';
import { money } from '../../../../../lib/crm/money';
import { callLine } from '../../../../../lib/crm/calls';
import { TASK_PRIORITIES } from '../../../../../lib/crm/task-labels';
import { workspaceDate } from '../../../../../lib/ux/workspace-date';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Field } from '../../../../../components/ui/Field';
import { FormDialog } from '../../../../../components/ui/FormDialog';
import { Icon } from '../../../../../components/ui/Icon';
import { LocalTime } from '../../../../../components/ui/LocalTime';
import { ContactView } from '../../../../../components/crm/ContactView';
import { setContactTagsAction, updateContactAction } from '../actions';
import { createTaskV2Action } from '../../../tasks/actions';


export default async function ContactDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const ctx = await getCrmContext();
  if (!ctx) return null;
  const { id } = await params;
  const { tab } = await searchParams;
  const activeTab = tab === 'timeline' ? 'timeline' : 'overview';

  const [{ data: contact }, membersRes, accountsRes, leadsRes, dealsRes, tasksRes, callsRes, aroundRes] = await Promise.all([
    ctx.db.from('crm_contact_list').select('*').eq('organization_id', ctx.organizationId).eq('id', id).maybeSingle(),
    listMembers(ctx),
    ctx.db.from('accounts').select('id, name').eq('organization_id', ctx.organizationId).order('name').limit(200),
    ctx.db.from('crm_lead_list').select('id, full_name, stage, source, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('created_at', { ascending: false }).limit(20),
    ctx.db.from('deals').select('id, title, stage, amount, currency, expected_close_date, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('created_at', { ascending: false }).limit(20),
    ctx.db.from('tasks').select('id, title, due_date, status, task_status, priority, outcome, lead_id, completed_at, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('due_date', { ascending: true }).limit(50),
    ctx.db.from('crm_calls').select('id, direction, outcome, duration_sec, notes, called_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('called_at', { ascending: false }).limit(30),
    ctx.db.from('contacts').select('id').eq('organization_id', ctx.organizationId).order('created_at', { ascending: false }).order('id').limit(100),
  ]);

  if (!contact) notFound();

  const members = membersRes.ok ? membersRes.value : [];
  const ownerMap = new Map(members.map(m => [m.userId, m.email.split('@')[0]]));
  const accounts = (accountsRes.data ?? []) as { id: string; name: string }[];
  const leads = (leadsRes.data ?? []) as { id: string; full_name: string; stage: string; source: string | null; created_at: string }[];
  const deals = (dealsRes.data ?? []) as { id: string; title: string; stage: string; amount: number; currency: string; expected_close_date: string | null; created_at: string }[];
  const tasks = (tasksRes.data ?? []) as { id: string; title: string; due_date: string; status: string; task_status: string; priority: string; outcome: string | null; completed_at: string | null; created_at: string }[];
  const calls = (callsRes.data ?? []) as { id: string; direction: string; outcome: string | null; duration_sec: number | null; notes: string | null; called_at: string }[];

  const tags: string[] = Array.isArray(contact.tags) ? contact.tags : [];
  const ownerLabel = contact.owner_id === ctx.userId ? 'You' : contact.owner_id ? (ownerMap.get(contact.owner_id) ?? 'Member') : 'Nobody yet';
  const ids = (aroundRes.data ?? []).map(x => x.id as string), at = ids.indexOf(id);
  const today = workspaceDate(ctx.timeZone ?? 'UTC');
  const manager = ctx.role !== 'employee';
  const phone = contact.contact_hidden ? null : (contact.phone as string | null), email = contact.contact_hidden ? null : (contact.email as string | null);
  const place = [contact.mailing_city, contact.mailing_country].filter(Boolean).join(', ');

  const timeline = [
    ...deals.map(d => ({ at: d.created_at, text: `Deal added: ${d.title}, ${money(Number(d.amount ?? 0), d.currency)}` })),
    ...leads.map(l => ({ at: l.created_at, text: `Lead added: ${l.full_name}` })),
    ...tasks.map(t => ({ at: t.completed_at ?? t.created_at, text: t.status === 'done' ? `To-do finished: ${t.title}${t.outcome ? `. Outcome: ${t.outcome}` : ''}` : `To-do added: ${t.title}` })),
    ...calls.map(c => ({ at: c.called_at, text: callLine(c) })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const fact = (label: string, value: ReactNode, wide?: boolean) => ({ label, value, wide });
  const hidden = 'Hidden by your role';

  return <ContactView id={id} name={contact.full_name} tags={tags} prevId={at > 0 ? ids[at - 1] : null} nextId={at >= 0 ? ids[at + 1] ?? null : null}
    sub={<>{contact.title && `${contact.title}${contact.account_name ? ' at ' : ', '}`}{contact.account_id && contact.account_name && <><Link href={`/work/accounts/${contact.account_id}`}>{contact.account_name}</Link>, </>}{contact.owner_id ? `looked after by ${ownerLabel === 'You' ? 'you' : ownerLabel}` : 'nobody looks after this contact yet'}, added <LocalTime iso={contact.created_at} /></>}
    phone={phone} email={email} history={activeTab === 'timeline'} today={today} timeline={timeline}
    facts={[
      fact('Phone', contact.contact_hidden ? hidden : phone ?? 'Not added'),
      fact('Email', contact.contact_hidden ? hidden : email ?? 'Not added'),
      ...(!contact.contact_hidden && contact.secondary_phone ? [fact('Second phone', contact.secondary_phone)] : []),
      fact('Account', contact.account_id && contact.account_name ? <Link href={`/work/accounts/${contact.account_id}`}>{contact.account_name}</Link> : 'Not added'),
      fact('Job title', contact.title || 'Not added'),
      fact('Contact owner', ownerLabel),
      ...(contact.lead_source ? [fact('Source', contact.lead_source)] : []),
      ...(place ? [fact('City', place)] : []),
      ...(Number(contact.won_amount) > 0 ? [fact('Won deals', Number(contact.won_amount).toLocaleString('en-IN'))] : []),
      ...(contact.notes ? [fact('Notes', contact.notes, true)] : []),
    ]}
    tasks={tasks.filter(t => t.status === 'open').map(t => ({ id: t.id, title: t.title, due: t.due_date }))}
    done={tasks.filter(t => t.status !== 'open').map(t => ({ id: t.id, title: t.title, outcome: t.outcome, at: t.completed_at ?? t.created_at }))}
    deals={deals.map(d => ({ id: d.id, title: d.title, stage: d.stage, amount: money(Number(d.amount ?? 0), d.currency) }))}
    leads={leads.map(l => ({ id: l.id, name: l.full_name, stage: l.stage, at: l.created_at }))}
    calls={calls.map(c => ({ id: c.id, text: callLine(c), notes: c.notes, at: c.called_at }))}
    edit={<FormDialog label="Edit" title="Edit contact" primary={false}>
          <ActionForm action={updateContactAction} submit="Save contact">
            <input type="hidden" name="contactId" value={id} />
            <div className="form-grid">
              <Field id="fullName" name="fullName" label="Full name" required maxLength={120} defaultValue={contact.full_name} />
              <Field id="title" name="title" label="Job title" maxLength={120} defaultValue={contact.title ?? ''} />
              {!contact.contact_hidden && <>
                <Field id="phone" name="phone" type="tel" label="Phone" maxLength={30} defaultValue={contact.phone ?? ''} />
                <Field id="secondaryPhone" name="secondaryPhone" type="tel" label="Second phone" maxLength={30} defaultValue={contact.secondary_phone ?? ''} />
                <Field id="email" name="email" type="email" label="Email" maxLength={160} defaultValue={contact.email ?? ''} />
              </>}
              <div className="field"><label htmlFor="accountId">Account</label><select id="accountId" className="input" name="accountId" defaultValue={contact.account_id ?? ''}><option value="">No account</option>{contact.account_id && !accounts.some(a => a.id === contact.account_id) && <option value={contact.account_id}>{contact.account_name ?? 'Current account'}</option>}{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
              <Field id="leadSource" name="leadSource" label="Source" maxLength={60} defaultValue={contact.lead_source ?? ''} />
              {manager && <div className="field"><label htmlFor="ownerId">Owner</label><select id="ownerId" className="input" name="ownerId" defaultValue={contact.owner_id ?? ''}><option value="">Unassigned</option>{members.map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>}
              <Field id="mailingCity" name="mailingCity" label="City" maxLength={120} defaultValue={contact.mailing_city ?? ''} />
              <Field id="mailingCountry" name="mailingCountry" label="Country" maxLength={120} defaultValue={contact.mailing_country ?? ''} />
            </div>
            <div className="field"><label htmlFor="notes">Notes</label><textarea id="notes" className="input" name="notes" rows={3} maxLength={4000} defaultValue={contact.notes ?? ''} /></div>
          </ActionForm>
        </FormDialog>}
    tagForm={<ActionForm action={setContactTagsAction} submit="Save tags"><input type="hidden" name="contactId" value={id} /><Field id="tags" name="tags" label="Tags, separated by commas" defaultValue={tags.join(', ')} /></ActionForm>}
    addTask={<ActionForm action={createTaskV2Action} submit="Add to-do" resetOnSuccess>
                  <input type="hidden" name="contactId" value={id} />
                  <div className="form-grid">
                    <Field id="task-title" name="title" label="What to do" required maxLength={200} />
                    <Field id="task-due" name="dueDate" label="When" type="date" required defaultValue={today} />
                    <div className="field"><label htmlFor="task-priority">Priority</label><select id="task-priority" className="input" name="priority" defaultValue="normal">{TASK_PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                  </div>
                </ActionForm>}
  />;
}
