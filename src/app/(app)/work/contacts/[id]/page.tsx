import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext } from '../../../../../lib/crm/context';
import { listMembers } from '../../../../../lib/crm/service';
import { money } from '../../../../../lib/crm/money';
import { callLine } from '../../../../../lib/crm/calls';
import { TASK_PRIORITIES } from '../../../../../lib/crm/task-labels';
import { workspaceDate } from '../../../../../lib/ux/workspace-date';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Card } from '../../../../../components/ui/Card';
import { Field } from '../../../../../components/ui/Field';
import { FormDialog } from '../../../../../components/ui/FormDialog';
import { Icon } from '../../../../../components/ui/Icon';
import { LocalTime } from '../../../../../components/ui/LocalTime';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { TaskDone } from '../../../../../components/ux/TaskDone';
import { setContactTagsAction, updateContactAction } from '../actions';
import { createTaskV2Action } from '../../../tasks/actions';

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';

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

  const [{ data: contact }, membersRes, accountsRes, leadsRes, dealsRes, tasksRes, callsRes] = await Promise.all([
    ctx.db.from('crm_contact_list').select('*').eq('organization_id', ctx.organizationId).eq('id', id).maybeSingle(),
    listMembers(ctx),
    ctx.db.from('accounts').select('id, name').eq('organization_id', ctx.organizationId).order('name').limit(200),
    ctx.db.from('crm_lead_list').select('id, full_name, stage, source, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('created_at', { ascending: false }).limit(20),
    ctx.db.from('deals').select('id, title, stage, amount, currency, expected_close_date, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('created_at', { ascending: false }).limit(20),
    ctx.db.from('tasks').select('id, title, due_date, status, task_status, priority, outcome, lead_id, completed_at, created_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('due_date', { ascending: true }).limit(50),
    ctx.db.from('crm_calls').select('id, direction, outcome, duration_sec, notes, called_at').eq('organization_id', ctx.organizationId).eq('contact_id', id).order('called_at', { ascending: false }).limit(30),
  ]);

  if (!contact) notFound();

  const members = membersRes.ok ? membersRes.value : [];
  const ownerMap = new Map(members.map(m => [m.userId, m.email.split('@')[0]]));
  const accounts = (accountsRes.data ?? []) as { id: string; name: string }[];
  const leads = (leadsRes.data ?? []) as { id: string; full_name: string; stage: string; source: string | null; created_at: string }[];
  const deals = (dealsRes.data ?? []) as { id: string; title: string; stage: string; amount: number; currency: string; expected_close_date: string | null; created_at: string }[];
  const tasks = (tasksRes.data ?? []) as { id: string; title: string; due_date: string; status: string; task_status: string; priority: string; outcome: string | null; completed_at: string | null; created_at: string }[];
  const calls = (callsRes.data ?? []) as { id: string; direction: string; outcome: string | null; duration_sec: number | null; notes: string | null; called_at: string }[];

  const openTasks = tasks.filter(t => t.status === 'open');
  const tags: string[] = Array.isArray(contact.tags) ? contact.tags : [];
  const ownerLabel = contact.owner_id ? (ownerMap.get(contact.owner_id) ?? 'Member') : 'Unassigned';
  const today = workspaceDate(ctx.timeZone ?? 'UTC');
  const manager = ctx.role !== 'employee';
  const phone = contact.contact_hidden ? null : (contact.phone as string | null), email = contact.contact_hidden ? null : (contact.email as string | null);
  const place = [contact.mailing_city, contact.mailing_country].filter(Boolean).join(', ');
  const chip = (d: string) => <span className={`due-chip ${d < today ? 'late' : d === today ? 'today' : 'later'}`}>{d < today ? `Late, ${fmtDate(d)}` : d === today ? 'Today' : fmtDate(d)}</span>;

  const timeline = [
    ...deals.map(d => ({ at: d.created_at, text: `Deal added: ${d.title}, ${money(Number(d.amount ?? 0), d.currency)}` })),
    ...leads.map(l => ({ at: l.created_at, text: `Lead added: ${l.full_name}` })),
    ...tasks.map(t => ({ at: t.completed_at ?? t.created_at, text: t.status === 'done' ? `To-do finished: ${t.title}${t.outcome ? `. Outcome: ${t.outcome}` : ''}` : `To-do added: ${t.title}` })),
    ...calls.map(c => ({ at: c.called_at, text: callLine(c) })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="stack">
      <PageHeader title={contact.full_name} back={{ href: '/work/contacts', label: 'Contacts' }} actions={<>
        {phone && <a className="btn primary" href={`tel:${phone}`}><Icon name="phone" size={17} />Call</a>}
        {phone && <a className="btn" href={`https://wa.me/${phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={17} />WhatsApp</a>}
        {email && <a className="btn" href={`mailto:${email}`}><Icon name="mail" size={17} />Email</a>}
        <FormDialog label="Edit" title="Edit contact" primary={false}>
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
        </FormDialog>
      </>} />

      <div className="person">
        <aside className="card person-card" aria-label="Contact details">
          <div className="person-top"><span className="lt-av" aria-hidden="true">{initials(contact.full_name)}</span><span><strong>{contact.title || 'Contact'}</strong>{contact.account_id && contact.account_name && <Link href={`/work/accounts/${contact.account_id}`}>{contact.account_name}</Link>}</span></div>
          <dl>
            <div><dt>Phone</dt><dd>{contact.contact_hidden ? 'Hidden by your role' : phone ?? 'Not added'}</dd></div>
            {!contact.contact_hidden && contact.secondary_phone && <div><dt>Second phone</dt><dd>{contact.secondary_phone}</dd></div>}
            <div><dt>Email</dt><dd>{contact.contact_hidden ? 'Hidden by your role' : email ?? 'Not added'}</dd></div>
            <div><dt>Owner</dt><dd>{ownerLabel}</dd></div>
            {contact.lead_source && <div><dt>Source</dt><dd>{contact.lead_source}</dd></div>}
            {place && <div><dt>Place</dt><dd>{place}</dd></div>}
            {contact.notes && <div><dt>Notes</dt><dd className="pre">{contact.notes}</dd></div>}
          </dl>
          <div className="person-tags">{tags.length > 0 && <span className="tags">{tags.map(t => <span key={t} className="tag-chip">{t}</span>)}</span>}
            <details className="ld-more"><summary>{tags.length ? 'Change tags' : 'Add tags'}</summary>
              <ActionForm action={setContactTagsAction} submit="Save tags"><input type="hidden" name="contactId" value={id} /><Field id="tags" name="tags" label="Tags, separated by commas" defaultValue={tags.join(', ')} /></ActionForm></details></div>
        </aside>

        <div className="stack person-main">
          <nav className="views" aria-label="Contact pages">
            <Link href={`/work/contacts/${id}`} aria-current={activeTab === 'overview' ? 'page' : undefined}>Overview</Link>
            <Link href={`/work/contacts/${id}?tab=timeline`} aria-current={activeTab === 'timeline' ? 'page' : undefined}>History</Link>
          </nav>
          {activeTab === 'timeline' ? <Card title="What has happened">
            {timeline.length === 0 ? <p className="muted">Nothing has happened yet.</p> : <ol className="timeline">{timeline.map((x, i) => <li key={i}><p>{x.text}</p><small className="muted"><LocalTime iso={x.at} /></small></li>)}</ol>}
          </Card> : <>
            <Card title="To-dos">
              {openTasks.length === 0 ? <p className="muted">Nothing planned.</p> : <ul className="ld-tasks">{openTasks.map(t => <li key={t.id}>{chip(t.due_date)}<span className="grow"><Link href={`/tasks/${t.id}`}>{t.title}</Link></span><TaskDone taskId={t.id} title={t.title} compact /></li>)}</ul>}
              <details className="ld-more"><summary>Add a to-do</summary>
                <ActionForm action={createTaskV2Action} submit="Add to-do" resetOnSuccess>
                  <input type="hidden" name="contactId" value={id} />
                  <div className="form-grid">
                    <Field id="task-title" name="title" label="What to do" required maxLength={200} />
                    <Field id="task-due" name="dueDate" label="When" type="date" required defaultValue={today} />
                    <div className="field"><label htmlFor="task-priority">Priority</label><select id="task-priority" className="input" name="priority" defaultValue="normal">{TASK_PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                  </div>
                </ActionForm></details>
            </Card>
            <Card title="Deals">
              {deals.length === 0 ? <p className="muted">No deals with this person yet.</p> : <ul className="linked">{deals.map(d => <li key={d.id}><Link href={`/work/deals/${d.id}`}>{d.title}</Link><span className="badge">{d.stage}</span><strong className="num">{money(Number(d.amount ?? 0), d.currency)}</strong></li>)}</ul>}
            </Card>
            <Card title="Leads">
              {leads.length === 0 ? <p className="muted">No leads for this person.</p> : <ul className="linked">{leads.map(l => <li key={l.id}><Link href={`/work/leads/${l.id}`}>{l.full_name}</Link><span className="badge">{l.stage}</span><span className="muted"><LocalTime iso={l.created_at} /></span></li>)}</ul>}
            </Card>
            {calls.length > 0 && <Card title="Calls"><ul className="linked">{calls.slice(0, 5).map(c => <li key={c.id}><span className="grow">{callLine(c)}</span><span className="muted"><LocalTime iso={c.called_at} /></span></li>)}</ul></Card>}
          </>}
        </div>
      </div>
    </div>
  );
}
