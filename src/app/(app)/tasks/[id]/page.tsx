import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext } from '../../../../lib/crm/context';
import { listMembers } from '../../../../lib/crm/service';
import { ActionForm } from '../../../../components/ui/ActionForm';
import { Icon } from '../../../../components/ui/Icon';
import { TaskDone } from '../../../../components/ux/TaskDone';
import { addTaskNoteAction, updateTaskAction } from '../actions';

const fmt = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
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

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div className="row" style={{ alignItems: 'center', gap: 10 }}>
          <Link href="/tasks" className="btn quiet sm">← Tasks</Link>
          <h1 style={{ margin: 0, fontSize: 22 }}>{task.title}</h1>
          <span className="badge">{task.task_status ?? task.status}</span>
          <span className="badge">{task.priority ?? 'normal'}</span>
        </div>
        {task.status === 'open' && <TaskDone taskId={task.id} title={task.title} />}
      </div>

      <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <div><span className="small muted">Due Date</span><div><strong>{fmtDate(task.due_date)}</strong></div></div>
        <div><span className="small muted">Priority</span><div style={{ textTransform: 'capitalize' }}><strong>{task.priority ?? 'normal'}</strong></div></div>
        <div><span className="small muted">Status</span><div><strong>{task.task_status ?? task.status}</strong></div></div>
        <div><span className="small muted">Task Owner</span><div><strong>{ownerMap.get(task.owner_id) ?? 'Member'}</strong></div></div>
        <div><span className="small muted">Repeat</span><div style={{ textTransform: 'capitalize' }}><strong>{task.repeat_rule || 'None'}</strong></div></div>
      </div>

      <div className="rec">
        <div className="stack">
          <section className="card stack">
            <strong>Task Information & Edit</strong>
            <ActionForm action={updateTaskAction} submit="Save task">
              <input type="hidden" name="taskId" value={id} />
              <div className="grid2">
                <label className="field"><span>Subject</span><input className="input" name="title" defaultValue={task.title} required /></label>
                <label className="field"><span>Due date</span><input className="input" name="dueDate" type="date" defaultValue={task.due_date} required /></label>
                <label className="field">
                  <span>Status</span>
                  <select className="input" name="taskStatus" defaultValue={task.task_status ?? (task.status === 'done' ? 'completed' : 'not_started')}>
                    <option value="not_started">Not Started</option>
                    <option value="in_progress">In Progress</option>
                    <option value="waiting">Waiting</option>
                    <option value="deferred">Deferred</option>
                    <option value="completed">Completed</option>
                  </select>
                </label>
                <label className="field">
                  <span>Priority</span>
                  <select className="input" name="priority" defaultValue={task.priority ?? 'normal'}>
                    <option value="highest">Highest</option>
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                    <option value="low">Low</option>
                  </select>
                </label>
                {ctx.role !== 'employee' && (
                  <label className="field">
                    <span>Owner</span>
                    <select className="input" name="ownerId" defaultValue={task.owner_id}>
                      {members.map(m => <option key={m.userId} value={m.userId}>{m.email.split('@')[0]}</option>)}
                    </select>
                  </label>
                )}
                <label className="field">
                  <span>Repeat</span>
                  <select className="input" name="repeatRule" defaultValue={task.repeat_rule ?? ''}>
                    <option value="">None</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </label>
              </div>
              <label className="field"><span>Tags (comma separated)</span><input className="input" name="tags" defaultValue={tags.join(', ')} /></label>
              <label className="field"><span>Description</span><textarea className="input" name="description" rows={3} defaultValue={task.description ?? ''} /></label>
            </ActionForm>
          </section>

          <section className="card stack">
            <strong>Notes ({notes.length})</strong>
            <ActionForm action={addTaskNoteAction} submit="Add note" resetOnSuccess>
              <input type="hidden" name="taskId" value={id} />
              <textarea className="input" name="body" rows={2} required placeholder="Add a note on this task..." />
            </ActionForm>
            {notes.length > 0 && (
              <ul className="ld-notes">
                {notes.map(n => (
                  <li key={n.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                    <div className="row small muted" style={{ justifyContent: 'space-between' }}>
                      <span>{ownerMap.get(n.created_by) ?? 'Member'}</span>
                      <span>{fmt(n.created_at)}</span>
                    </div>
                    <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="stack">
          <div className="card stack">
            <strong>Related Record</strong>
            {lead && (
              <div className="stack" style={{ gap: 6 }}>
                <span className="small muted">Lead · {lead.stage}</span>
                <Link href={`/work/leads/${lead.id}`} style={{ fontWeight: 600 }}>{lead.full_name}</Link>
                {!lead.contact_hidden && lead.phone && (
                  <div className="row" style={{ gap: 6 }}>
                    <a className="btn sm" href={`tel:${lead.phone}`}><Icon name="phone" size={14} />{lead.phone}</a>
                    <a className="btn sm" href={`https://wa.me/${String(lead.phone).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={14} />WhatsApp</a>
                  </div>
                )}
              </div>
            )}
            {contact && (
              <div className="stack" style={{ gap: 6 }}>
                <span className="small muted">Contact {contact.title ? `· ${contact.title}` : ''}</span>
                <Link href={`/work/contacts/${contact.id}`} style={{ fontWeight: 600 }}>{contact.full_name}</Link>
                {!contact.contact_hidden && contact.phone && (
                  <a className="btn sm" href={`tel:${contact.phone}`}><Icon name="phone" size={14} />{contact.phone}</a>
                )}
              </div>
            )}
            {deal && (
              <div className="stack" style={{ gap: 6 }}>
                <span className="small muted">Deal · {deal.stage}</span>
                <Link href={`/work/deals/${deal.id}`} style={{ fontWeight: 600 }}>{deal.title}</Link>
                <span className="small">{deal.currency} {Number(deal.amount ?? 0).toLocaleString()}</span>
              </div>
            )}
            {!lead && !contact && !deal && <p className="small muted" style={{ margin: 0 }}>Standalone task (no linked record).</p>}
          </div>

          {task.outcome && (
            <div className="card stack">
              <strong>Completion Outcome</strong>
              <p style={{ margin: 0 }}>{task.outcome}</p>
              {task.completed_at && <span className="small muted">Closed {fmt(task.completed_at)}</span>}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
