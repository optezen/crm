import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../../lib/crm/context';
import { getLead, isManager, listMembers } from '../../../../../lib/crm/service';
import { SOURCE_LABEL, type ActivityRow, type MemberRow } from '../../../../../lib/crm/types';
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
import { addNoteAction, assignAction, completeTaskAction, createTaskAction, setConsentAction, setTagsAction, updateLeadAction } from '../actions';

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

export default async function LeadDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  const [res, mem, activeBp, conversion] = await Promise.all([
    getLead(ctx, id),
    listMembers(ctx),
    getActiveBlueprintForModule(ctx.organizationId, 'leads'),
    ctx.db.from('deals').select('id').eq('organization_id', ctx.organizationId).eq('lead_id', id).order('created_at').limit(1).maybeSingle(),
  ]);
  if (!res.ok) notFound();
  const { lead, activities, tasks } = res.value;
  const members: MemberRow[] = mem.ok ? mem.value : [];
  const manager = isManager(ctx.role);
  const name = (uid: string | null) => uid === null ? 'Unassigned' : uid === ctx.userId ? 'you' : members.find(m => m.userId === uid)?.email ?? 'a former member';
  const today = new Date().toISOString().slice(0, 10);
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
  return <div className="stack">
    <PageHeader title={lead.fullName} back={{ href: '/work/leads', label: 'Leads' }} badge={<span className="badge accent">{lead.stage}</span>} description={`${SOURCE_LABEL[lead.source]}, ${lead.assignedTo === null ? 'unassigned' : `owned by ${name(lead.assignedTo)}`}`} actions={<>
      {phone && <a className="btn" href={`tel:${phone}`}><Icon name="phone" size={19} />Call</a>}
      {phone && <a className="btn" href={`https://wa.me/${phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={19} />WhatsApp</a>}
      {email && <a className="btn" href={`mailto:${email}`}><Icon name="mail" size={19} />Email</a>}
      {!isConverted && <LeadMacrosBar leadId={lead.id} />}
      {conversion.error ? null : conversion.data
        ? <Link className="btn primary" href={`/work/deals/${conversion.data.id}`}>View deal</Link>
        : <ConvertLeadButton leadId={lead.id} leadName={lead.fullName} />}
    </>} />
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
      />
    ) : (
      <StageStepper leadId={lead.id} stages={[...ctx.stages]} current={lead.stage} />
    )}
    <div className="rec">
      <div className="stack">
        <Card title="Notes">
          <ActionForm action={addNoteAction} submit="Save note" resetOnSuccess>
            <input type="hidden" name="leadId" value={lead.id} />
            <textarea id="note" name="note" className="input" required maxLength={4000} rows={3} aria-label="Note" placeholder="Call outcome, what they asked for, next step" />
          </ActionForm>
        </Card>
        <Card title="To-dos">
          {tasks.length === 0 && <p className="muted">No to-dos yet.</p>}
          {tasks.map(t => <div className="stack" style={{ gap: 6, paddingBottom: 12, marginBottom: 12, borderBottom: '1px solid var(--line)' }} key={t.id}>
            <div className="row"><strong>{t.title}</strong>
              {t.status === 'done' ? <span className="badge done">Done</span> : <span className={t.dueDate < today ? 'badge late' : 'badge'}>{t.dueDate < today ? 'Overdue ' : 'Due '}{fmtDate(t.dueDate)}</span>}
              <span className="muted">{name(t.ownerId) === 'you' ? 'You' : name(t.ownerId)}</span></div>
            {t.status === 'done'
              ? <p className="muted">Outcome: {t.outcome}{t.completedAt && <>, <LocalTime iso={t.completedAt} /></>}</p>
              : (manager || t.ownerId === ctx.userId) && <ActionForm action={completeTaskAction} submit="Mark done" className="inline">
                  <input type="hidden" name="taskId" value={t.id} />
                  <Field id={`outcome-${t.id}`} name="outcome" label="What happened?" required maxLength={1000} />
                </ActionForm>}
          </div>)}
          <details open={open.length === 0}><summary>Add a to-do</summary>
            <div style={{ marginTop: 12 }}><ActionForm action={createTaskAction} submit="Add to-do" resetOnSuccess>
              <input type="hidden" name="leadId" value={lead.id} />
              <div className="form-grid">
                <Field id="title" name="title" label="What to do" required maxLength={200} />
                <Field id="dueDate" name="dueDate" label="When" type="date" required defaultValue={today} />
                <div className="field"><label htmlFor="ownerId">Who</label><select id="ownerId" name="ownerId" className="input" defaultValue={ctx.userId}>{members.filter(m => manager || m.userId === ctx.userId).map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>
              </div>
            </ActionForm></div></details>
        </Card>
        <Card title="What has happened">
          <ol className="timeline">{activities.map(a => <li key={a.id}>
            <p>{describe(a)}</p>
            <small className="muted">{a.actorId ? name(a.actorId) === 'you' ? 'You' : name(a.actorId) : 'System'}, <LocalTime iso={a.createdAt} /></small>
          </li>)}</ol>
        </Card>
      </div>
      <div className="stack">
        <Card title="Details">
          <div className="zfields"><div><span>Phone</span><strong>{lead.contactHidden ? 'Hidden by your role' : lead.phone ?? 'None'}</strong></div><div><span>Email</span><strong>{lead.contactHidden ? 'Hidden by your role' : lead.email ?? 'None'}</strong></div><div><span>Source</span><strong>{SOURCE_LABEL[lead.source]}</strong></div><div className="wide"><span>What they need</span><strong>{lead.summary ?? 'Not recorded'}</strong></div></div>
          <details style={{ marginTop: 12 }}><summary>Edit details</summary>
            <div style={{ marginTop: 12 }}><ActionForm action={updateLeadAction} submit="Save changes">
              <input type="hidden" name="leadId" value={lead.id} />
              <LeadFields lead={lead} />
            </ActionForm></div></details>
        </Card>
        <Card title="Tags" description="Short labels such as VIP or Hot, used to find leads later">
          {lead.tags?.length ? <p className="tags">{lead.tags.map(t => <span key={t} className="tag-chip">{t}</span>)}</p> : <p className="muted">No tags yet.</p>}
          {(manager || lead.assignedTo === null || lead.assignedTo === ctx.userId) && <ActionForm action={setTagsAction} submit="Save tags">
            <input type="hidden" name="leadId" value={lead.id} />
            <Field id="tags" name="tags" label="Tags, separated by commas" defaultValue={(lead.tags ?? []).join(', ')} maxLength={330} hint="Up to 10 tags of 30 characters each." />
          </ActionForm>}
        </Card>
        <Card title="Who looks after this lead">
          {manager || canClaim
            ? <ActionForm action={assignAction} submit={manager ? 'Update owner' : 'Assign to me'} className="inline">
                <input type="hidden" name="leadId" value={lead.id} />
                {manager
                  ? <div className="field"><label htmlFor="assigneeId" className="sr-only">Owner</label><select id="assigneeId" name="assigneeId" className="input" defaultValue={lead.assignedTo ?? ''}><option value="">Unassigned</option>{members.map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>
                  : <input type="hidden" name="assigneeId" value={ctx.userId} />}
              </ActionForm>
            : <p className="muted">{lead.assignedTo === null ? 'Unassigned' : name(lead.assignedTo)}. Only managers can reassign.</p>}
        </Card>
        {consent?.ok && <ConsentCard view={consent.value} contactId={lead.contactId} hasPhone={!!lead.phone} action={setConsentAction} />}
      </div>
    </div>
  </div>;
}
