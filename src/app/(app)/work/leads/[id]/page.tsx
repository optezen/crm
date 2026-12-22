import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../../lib/crm/context';
import { getLead, isManager, listMembers } from '../../../../../lib/crm/service';
import { SOURCE_LABEL, type ActivityRow, type MemberRow } from '../../../../../lib/crm/types';
import { localDay } from '../../../../../lib/crm/validate';
import { TaskDone } from '../../../../../components/ux/TaskDone';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { LocalTime } from '../../../../../components/ui/LocalTime';
import { Icon } from '../../../../../components/ui/Icon';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { Card } from '../../../../../components/ui/Card';
import { Field } from '../../../../../components/ui/Field';
import { StageStepper } from '../../../../../components/crm/StageStepper';
import { BlueprintTransitionBar } from '../../../../../components/crm/BlueprintTransitionBar';
import { LeadMacrosBar } from '../../../../../components/crm/LeadMacrosBar';
import { ConvertLeadButton } from '../../../../../components/crm/ConvertLeadButton';
import { getActiveBlueprintForModule } from '../../../../../lib/blueprints/service';
import type { BlueprintRole } from '../../../../../lib/blueprints/types';
import { LeadFields } from '../LeadFields';
import { ConsentCard } from '../../../../../components/crm/ConsentCard';
import { getConsent } from '../../../../../lib/crm/consent';
import { addNoteAction, assignAction, createTaskAction, setConsentAction, setTagsAction, updateLeadAction } from '../actions';

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

export default async function LeadDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  const { id } = await params; const history = (await searchParams).tab === 'history';
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  const [res, mem, activeBp, conversion, origin, callsRes, neighborsRes] = await Promise.all([
    getLead(ctx, id),
    listMembers(ctx),
    getActiveBlueprintForModule(ctx.organizationId, 'leads'),
    ctx.db.from('deals').select('id, title, stage, amount, currency').eq('organization_id', ctx.organizationId).eq('lead_id', id).order('created_at').limit(1).maybeSingle(),
    ctx.db.from('lead_attribution').select('page_url').eq('organization_id', ctx.organizationId).eq('lead_id', id).maybeSingle(),
    ctx.db.from('calls').select('id, direction, outcome, duration_sec, notes, created_at').eq('organization_id', ctx.organizationId).eq('lead_id', id).order('created_at', { ascending: false }).limit(20),
    ctx.db.from('crm_lead_list').select('id').eq('organization_id', ctx.organizationId).order('created_at', { ascending: false }).limit(100),
  ]);
  if (!res.ok) notFound();
  const { lead, activities, tasks } = res.value;
  const calls = (callsRes.data ?? []) as { id: string; direction: string; outcome: string | null; duration_sec: number | null; notes: string | null; created_at: string }[];
  const navIds = (neighborsRes.data ?? []).map(x => x.id as string);
  const idx = navIds.indexOf(id);
  const prevId = idx > 0 ? navIds[idx - 1] : null;
  const nextId = idx >= 0 && idx < navIds.length - 1 ? navIds[idx + 1] : null;
  const members: MemberRow[] = mem.ok ? mem.value : [];
  const manager = isManager(ctx.role);
  const name = (uid: string | null) => uid === null ? 'Unassigned' : uid === ctx.userId ? 'you' : members.find(m => m.userId === uid)?.email.split('@')[0]!.replace(/^./, c => c.toUpperCase()) ?? 'a former member';
  const today = localDay(new Date(), ctx.timeZone);
  const describe = (a: ActivityRow) => {
    const m = a.meta as Record<string, string | string[] | null>;
    switch (a.kind) {
      case 'created': return `Lead created (${m.stage}, ${SOURCE_LABEL[m.source as keyof typeof SOURCE_LABEL] ?? m.source})`;
      case 'updated': return `Details updated: ${(m.fields as string[]).join(', ')}`;
      case 'stage_changed': return `Stage changed from ${m.from} to ${m.to}`;
      case 'assigned': return m.to ? `Assigned to ${name(m.to as string)}` : 'Unassigned';
      case 'task_created': return `To-do added: ${a.body} (due ${fmtDate(m.due_date as string)}, owner ${name(m.owner_id as string)})`;
      case 'task_completed': return `To-do finished: ${m.title}. Outcome: ${a.body}`;
      default: return a.body ?? '';
    }
  };
  const consent = lead.contactHidden ? null : await getConsent(ctx, lead.contactId); // people who cannot see the contact cannot manage consent either
  const isConverted = !conversion.error && Boolean(conversion.data);
  const canClaim = !manager && lead.assignedTo === null;
  const open = tasks.filter(t => t.status === 'open');
  const phone = lead.contactHidden ? null : lead.phone, email = lead.contactHidden ? null : lead.email;
  const canEdit = manager || lead.assignedTo === null || lead.assignedTo === ctx.userId;
  const next = open[0], later = open.slice(1);
  const notes = activities.filter(a => a.kind === 'note');
  const chip = (d: string) => <span className={`due-chip ${d < today ? 'late' : d === today ? 'today' : 'later'}`}>{d < today ? `Late, ${fmtDate(d)}` : d === today ? 'Today' : fmtDate(d)}</span>;
  const You = (uid: string | null) => name(uid) === 'you' ? 'You' : name(uid);
  const task = (t: (typeof tasks)[number]) => <li key={t.id}>{chip(t.dueDate)}<span className="grow"><strong>{t.title}</strong><small className="muted">{You(t.ownerId)}</small></span>{(manager || t.ownerId === ctx.userId) && <TaskDone taskId={t.id} title={t.title} compact />}</li>;
  // only what is known is listed, so the card never fills up with dashes
  const src = origin.data; const campaign = lead.utm?.campaign, ad = lead.utm?.content;
  const page = src?.page_url && /^https?:\/\//i.test(src.page_url) ? src.page_url : null;
  return <div className="stack ld">
    <PageHeader title={lead.fullName} back={{ href: '/work/leads', label: 'Leads' }} badge={lead.tags?.length ? <span className="tags">{lead.tags.map(t => <span key={t} className="tag-chip">{t}</span>)}</span> : undefined} actions={<>
      {prevId && <Link className="btn quiet sm" href={`/work/leads/${prevId}`} aria-label="Previous lead" title="Previous lead">← Prev</Link>}
      {nextId && <Link className="btn quiet sm" href={`/work/leads/${nextId}`} aria-label="Next lead" title="Next lead">Next →</Link>}
      <Link className="btn quiet sm" href={`/work/contacts/${lead.contactId}`}>Contact</Link>
      {phone && <a className="btn primary" href={`tel:${phone}`}><Icon name="phone" size={17} />Call</a>}
      {phone && <a className="btn" href={`https://wa.me/${phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={17} />WhatsApp</a>}
      {email && <a className="btn" href={`mailto:${email}`}><Icon name="mail" size={17} />Email</a>}
      {!isConverted && <LeadMacrosBar leadId={lead.id} />}
      {conversion.error ? null : conversion.data
        ? <Link className="btn" href={`/work/deals/${conversion.data.id}`}>View deal</Link>
        : <ConvertLeadButton leadId={lead.id} leadName={lead.fullName} />}
    </>} />
    <nav className="views" aria-label="Lead pages">
      <Link href={`/work/leads/${lead.id}`} aria-current={history ? undefined : 'page'}>Overview</Link>
      <Link href={`/work/leads/${lead.id}?tab=history`} aria-current={history ? 'page' : undefined}>History</Link>
    </nav>
    {history ? <Card title="What has happened">
      <ol className="timeline">{activities.map(a => <li key={a.id}>
        <p>{describe(a)}</p>
        <small className="muted">{a.actorId ? You(a.actorId) : 'System'}, <LocalTime iso={a.createdAt} /></small>
      </li>)}</ol>
    </Card> : <>
    {conversion.error && <p className="err" role="status">Could not check whether this lead is already converted. Refresh before converting it.</p>}
    {isConverted ? (
      <p className="notice" role="status">This lead was converted to a deal, so its stage can no longer change.</p>
    ) : activeBp ? (
      <BlueprintTransitionBar
        blueprintId={activeBp.blueprint.id}
        blueprintName={activeBp.blueprint.name}
        definition={activeBp.definition}
        recordId={lead.id}
        currentState={lead.stage}
        userRole={ctx.role as BlueprintRole}
        isOwner={lead.assignedTo === ctx.userId}
        existingFields={{ summary: lead.summary ?? '', assigned_to: lead.assignedTo ?? '' }}
        allowedStates={ctx.stages}
        owners={members.map(m => ({ id: m.userId, label: m.userId === ctx.userId ? `Me (${m.email})` : m.email }))}
      />
    ) : (
      <StageStepper leadId={lead.id} stages={[...ctx.stages]} current={lead.stage} />
    )}
    <Card title="Next to-do">
      {next ? <ul className="ld-tasks">{task(next)}{later.map(task)}</ul> : <p className="muted">Nothing planned.</p>}
      <details className="ld-more"><summary>Add a to-do</summary>
        <ActionForm action={createTaskAction} submit="Add to-do" resetOnSuccess>
          <input type="hidden" name="leadId" value={lead.id} />
          <div className="form-grid">
            <Field id="title" name="title" label="What to do" required maxLength={200} />
            <Field id="dueDate" name="dueDate" label="When" type="date" required defaultValue={today} />
            <div className="field"><label htmlFor="ownerId">Who</label><select id="ownerId" name="ownerId" className="input" defaultValue={ctx.userId}>{members.filter(m => manager || m.userId === ctx.userId).map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>
          </div>
        </ActionForm></details>
    </Card>
    <Card title="Details">
      <dl className="ld-facts">
        <div><dt>Phone</dt><dd>{lead.contactHidden ? 'Hidden by your role' : lead.phone ?? 'Not added'}</dd></div>
        <div><dt>Email</dt><dd>{lead.contactHidden ? 'Hidden by your role' : lead.email ?? 'Not added'}</dd></div>
        <div><dt>Owner</dt><dd>{You(lead.assignedTo)}{canClaim && <ActionForm action={assignAction} submit="Assign to me" className="inline"><input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="assigneeId" value={ctx.userId} /></ActionForm>}</dd></div>
        <div><dt>Source</dt><dd>{SOURCE_LABEL[lead.source]}</dd></div>
        <div><dt>Added</dt><dd><LocalTime iso={lead.createdAt} /></dd></div>
        <div><dt>Last call</dt><dd>{lead.lastCalledAt ? <LocalTime iso={lead.lastCalledAt} /> : 'Not called yet'}</dd></div>
        {campaign && <div><dt>Campaign</dt><dd>{campaign}</dd></div>}
        {ad && <div><dt>Ad</dt><dd>{ad}</dd></div>}
        {page && <div><dt>Landing page</dt><dd><a href={page} target="_blank" rel="noopener noreferrer">{page.replace(/^https?:\/\//i, '').split(/[?#]/)[0]}</a></dd></div>}
        <div className="wide"><dt>What they need</dt><dd>{lead.summary ?? 'Not added'}</dd></div>
      </dl>
      {canEdit && <details className="ld-more"><summary>Edit details</summary><div className="stack">
        <ActionForm action={updateLeadAction} submit="Save details">
          <input type="hidden" name="leadId" value={lead.id} />
          <LeadFields lead={lead} />
        </ActionForm>
        <div className="form-grid">
          {manager && <ActionForm action={assignAction} submit="Change owner">
            <input type="hidden" name="leadId" value={lead.id} />
            <div className="field"><label htmlFor="assigneeId">Owner</label><select id="assigneeId" name="assigneeId" className="input" defaultValue={lead.assignedTo ?? ''}><option value="">Unassigned</option>{members.map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>
          </ActionForm>}
          <ActionForm action={setTagsAction} submit="Save tags">
            <input type="hidden" name="leadId" value={lead.id} />
            <Field id="tags" name="tags" label="Tags, separated by commas" defaultValue={(lead.tags ?? []).join(', ')} maxLength={330} />
          </ActionForm>
        </div>
      </div></details>}
    </Card>
    <Card title={`Calls (${calls.length})`}>
      {calls.length === 0 ? <p className="muted">No calls logged yet.</p> : (
        <ul className="ld-notes">
          {calls.map(c => (
            <li key={c.id}>
              <p><strong>{c.direction}</strong>{c.outcome ? ` · ${c.outcome}` : ''}{c.duration_sec ? ` · ${c.duration_sec}s` : ''}{c.notes ? ` — ${c.notes}` : ''}</p>
              <small className="muted"><LocalTime iso={c.created_at} /></small>
            </li>
          ))}
        </ul>
      )}
    </Card>
    <Card title="Notes">
      <ActionForm action={addNoteAction} submit="Save note" resetOnSuccess>
        <input type="hidden" name="leadId" value={lead.id} />
        <textarea id="note" name="note" className="input" required maxLength={4000} rows={2} aria-label="Note" placeholder="Add a note" />
      </ActionForm>
      {notes.length > 0 && <ul className="ld-notes">{notes.slice(0, 5).map(a => <li key={a.id}><p>{a.body}</p><small className="muted">{a.actorId ? You(a.actorId) : 'System'}, <LocalTime iso={a.createdAt} /></small></li>)}</ul>}
      {notes.length > 5 && <p style={{ margin: '10px 0 0' }}><Link href={`/work/leads/${lead.id}?tab=history`}>See all {notes.length} notes</Link></p>}
    </Card>
    {consent?.ok && <details className="card ld-fold"><summary>WhatsApp permission<span className={`badge ${consent.value.current?.status === 'opted_in' ? 'ok' : 'done'}`}>{consent.value.current?.status === 'opted_in' ? 'Agreed' : consent.value.current ? 'Asked us to stop' : 'Not recorded'}</span><Icon name="down" size={15} /></summary><ConsentCard view={consent.value} contactId={lead.contactId} hasPhone={!!lead.phone} action={setConsentAction} /></details>}
    </>}
  </div>;
}
