import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext } from '../../../../lib/crm/context';
import { listMembers } from '../../../../lib/crm/service';
import { money } from '../../../../lib/crm/money';
import { TASK_PRIORITIES, TASK_REPEATS, taskPriorityLabel, taskRepeatLabel, taskStatusOf } from '../../../../lib/crm/task-labels';
import { workspaceDate } from '../../../../lib/ux/workspace-date';
import { ActionForm } from '../../../../components/ui/ActionForm';
import { Card } from '../../../../components/ui/Card';
import { Field } from '../../../../components/ui/Field';
import { Icon } from '../../../../components/ui/Icon';
import { LocalTime } from '../../../../components/ui/LocalTime';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { TaskStatusBar } from '../../../../components/crm/TaskStatusBar';
import { TaskDone } from '../../../../components/ux/TaskDone';
import { addTaskNoteAction, updateTaskAction } from '../actions';

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

export default async function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCrmContext();
  if (!ctx) return null;
  const { id } = await params;

  const [{ data: task }, membersRes, notesRes] = await Promise.all([
    ctx.db.from('tasks').select('*').eq('organization_id', ctx.organizationId).eq('id', id).maybeSingle(),
    listMembers(ctx),
    ctx.db.from('task_notes').select('id, body, created_by, created_at').eq('organization_id', ctx.organizationId).eq('task_id', id).order('created_at', { ascending: false }),
  ]);

  if (!task) notFound();

  const members = membersRes.ok ? membersRes.value : [];
  const ownerMap = new Map(members.map(m => [m.userId, m.email.split('@')[0]]));
  const notes = (notesRes.data ?? []) as { id: string; body: string; created_by: string; created_at: string }[];

  const [leadRes, contactRes, dealRes] = await Promise.all([
    task.lead_id ? ctx.db.from('crm_lead_list').select('id, full_name, phone, email, stage, contact_hidden').eq('organization_id', ctx.organizationId).eq('id', task.lead_id).maybeSingle() : Promise.resolve({ data: null }),
    task.contact_id ? ctx.db.from('crm_contact_list').select('id, full_name, phone, email, title, contact_hidden').eq('organization_id', ctx.organizationId).eq('id', task.contact_id).maybeSingle() : Promise.resolve({ data: null }),
    task.deal_id ? ctx.db.from('deals').select('id, title, stage, amount, currency').eq('organization_id', ctx.organizationId).eq('id', task.deal_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const lead = leadRes.data;
  const contact = contactRes.data;
  const deal = dealRes.data;
  const tags: string[] = Array.isArray(task.tags) ? task.tags : [];

  const today = workspaceDate(ctx.timeZone ?? 'UTC'), open = task.status === 'open', due = task.due_date as string;
  const person = lead ?? contact, phone = person && !person.contact_hidden ? (person.phone as string | null) : null;

  return (
    <div className="stack">
      <PageHeader title={task.title} back={{ href: '/tasks', label: 'To-do' }} badge={tags.length > 0 && <span className="tags">{tags.map(t => <span key={t} className="tag-chip">{t}</span>)}</span>} actions={open ? <TaskDone taskId={task.id} title={task.title} /> : undefined} />
      <TaskStatusBar taskId={task.id} current={taskStatusOf(task)} />
      <div className="rec">
        <div className="stack">
          <Card title="Details">
            <dl className="ld-facts">
              <div><dt>When</dt><dd><span className={`due-chip ${!open ? 'plain' : due < today ? 'late' : due === today ? 'today' : 'later'}`}>{open && due < today ? `Late, ${fmtDate(due)}` : open && due === today ? 'Today' : fmtDate(due)}</span></dd></div>
              <div><dt>Priority</dt><dd><span className={`prio p-${task.priority ?? 'normal'}`}>{taskPriorityLabel(task.priority)}</span></dd></div>
              <div><dt>Who</dt><dd>{task.owner_id === ctx.userId ? 'You' : ownerMap.get(task.owner_id) ?? 'A former member'}</dd></div>
              <div><dt>Repeat</dt><dd>{taskRepeatLabel(task.repeat_rule)}</dd></div>
              {task.description && <div className="wide"><dt>Notes</dt><dd>{task.description}</dd></div>}
              {task.outcome && <div className="wide"><dt>Outcome</dt><dd>{task.outcome}</dd></div>}
              {task.completed_at && <div><dt>Finished</dt><dd><LocalTime iso={task.completed_at} /></dd></div>}
            </dl>
            <details className="ld-more"><summary>Edit details</summary>
              <ActionForm action={updateTaskAction} submit="Save to-do">
                <input type="hidden" name="taskId" value={id} />
                <div className="form-grid">
                  <Field id="title" name="title" label="What to do" required maxLength={200} defaultValue={task.title} />
                  <Field id="dueDate" name="dueDate" type="date" label="When" required defaultValue={due} />
                  <div className="field"><label htmlFor="priority">Priority</label><select id="priority" className="input" name="priority" defaultValue={task.priority ?? 'normal'}>{TASK_PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                  {ctx.role !== 'employee' && <div className="field"><label htmlFor="ownerId">Who will do it?</label><select id="ownerId" className="input" name="ownerId" defaultValue={task.owner_id}>{members.map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>}
                  <div className="field"><label htmlFor="repeatRule">Repeat</label><select id="repeatRule" className="input" name="repeatRule" defaultValue={task.repeat_rule ?? ''}>{TASK_REPEATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                  <Field id="tags" name="tags" label="Tags, separated by commas" defaultValue={tags.join(', ')} />
                </div>
                <div className="field"><label htmlFor="description">Notes</label><textarea id="description" className="input" name="description" rows={3} maxLength={4000} defaultValue={task.description ?? ''} /></div>
              </ActionForm></details>
          </Card>
          <Card title="Comments">
            <ActionForm action={addTaskNoteAction} submit="Add comment" resetOnSuccess>
              <input type="hidden" name="taskId" value={id} />
              <textarea className="input" name="body" rows={2} required aria-label="Comment" placeholder="Write a comment" />
            </ActionForm>
            {notes.length > 0 && <ul className="ld-notes">{notes.map(n => <li key={n.id}><p>{n.body}</p><small className="muted">{n.created_by === ctx.userId ? 'You' : ownerMap.get(n.created_by) ?? 'A former member'}, <LocalTime iso={n.created_at} /></small></li>)}</ul>}
          </Card>
        </div>
        <Card title="This is for">
          {!person && !deal && <p className="muted">Not linked to anyone.</p>}
          {person && <div className="tk-person"><Link href={lead ? `/work/leads/${person.id}` : `/work/contacts/${person.id}`}>{person.full_name}</Link><small className="muted">{lead ? `Lead, ${lead.stage}` : contact?.title ? `Contact, ${contact.title}` : 'Contact'}</small>
            {phone && <div className="row"><a className="btn primary" href={`tel:${phone}`}><Icon name="phone" size={16} />Call</a><a className="btn" href={`https://wa.me/${phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={16} />WhatsApp</a></div>}</div>}
          {deal && <div className="tk-person"><Link href={`/work/deals/${deal.id}`}>{deal.title}</Link><small className="muted">Deal, {deal.stage}, {money(Number(deal.amount ?? 0), deal.currency)}</small></div>}
        </Card>
      </div>
    </div>
  );
}
