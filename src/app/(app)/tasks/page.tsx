import Link from 'next/link';
import { getCrmContext } from '../../../lib/crm/context';
import { listMembers } from '../../../lib/crm/service';
import { workspaceDate } from '../../../lib/ux/workspace-date';
import { ActionForm } from '../../../components/ui/ActionForm';
import { Notice } from '../../../components/ui/Notice';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SavedViewsBar, type SavedViewItem } from '../../../components/crm/SavedViewsBar';
import { TasksBoard, type TaskRowView } from '../../../components/crm/TasksBoard';
import { createTaskV2Action } from './actions';

const PAGE = 30;
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? '';

export default async function Tasks({ searchParams }: { searchParams: Promise<{ [k: string]: string | string[] | undefined }> }) {
  const ctx = await getCrmContext();
  if (!ctx) return null;
  const sp = await searchParams;

  const view = one(sp.view) || 'open';
  const scope = one(sp.scope) === 'all' && ctx.role !== 'employee' ? 'all' : 'mine';
  const mode = one(sp.mode) === 'kanban' ? 'kanban' : 'list';
  const q = one(sp.q);
  const priority = one(sp.priority);
  const taskStatus = one(sp.taskStatus);
  const ownerFilter = one(sp.owner);
  const dueFrom = one(sp.dueFrom);
  const dueTo = one(sp.dueTo);
  const page = Math.max(1, Number(one(sp.page)) || 1);

  const today = workspaceDate(ctx.timeZone ?? 'UTC');
  const manager = ctx.role !== 'employee';

  const [membersRes, viewsRes, leadsRes, contactsRes] = await Promise.all([
    listMembers(ctx),
    ctx.db.from('saved_views').select('id, name, query_string, is_shared, created_by').eq('organization_id', ctx.organizationId).eq('module', 'tasks').order('created_at'),
    ctx.db.from('crm_lead_list').select('id, full_name').eq('organization_id', ctx.organizationId).order('updated_at', { ascending: false }).limit(100),
    ctx.db.from('crm_contact_list').select('id, full_name').eq('organization_id', ctx.organizationId).order('full_name').limit(100),
  ]);

  const members = membersRes.ok ? membersRes.value : [];
  const ownerMap = new Map(members.map(m => [m.userId, m.email.split('@')[0]]));
  const customViews = (viewsRes.data ?? []) as SavedViewItem[];
  const recentLeads = (leadsRes.data ?? []) as { id: string; full_name: string }[];
  const recentContacts = (contactsRes.data ?? []) as { id: string; full_name: string }[];

  let query = ctx.db.from('tasks')
    .select('id, title, due_date, status, task_status, priority, outcome, lead_id, contact_id, deal_id, owner_id, tags', { count: 'exact' })
    .eq('organization_id', ctx.organizationId);

  if (scope === 'mine') query = query.eq('owner_id', ctx.userId);
  if (ownerFilter) query = query.eq('owner_id', ownerFilter);
  if (view === 'done') query = query.eq('status', 'done');
  else if (view === 'overdue') query = query.eq('status', 'open').lt('due_date', today);
  else if (view === 'today') query = query.eq('status', 'open').eq('due_date', today);
  else if (view === 'high') query = query.eq('status', 'open').in('priority', ['highest', 'high']);
  else if (view === 'open') query = query.eq('status', 'open');

  if (priority) query = query.eq('priority', priority);
  if (taskStatus) query = query.eq('task_status', taskStatus);
  if (q) query = query.ilike('title', `%${q}%`);
  if (dueFrom) query = query.gte('due_date', dueFrom);
  if (dueTo) query = query.lte('due_date', dueTo);

  const limit = mode === 'kanban' ? 100 : PAGE;
  const from = mode === 'kanban' ? 0 : (page - 1) * PAGE;
  const { data, count, error } = await query.order('due_date', { ascending: view !== 'done' }).range(from, from + limit - 1);

  if (error) {
    return (
      <Notice title="Tasks could not be loaded">
        {error.message.includes('priority') || error.message.includes('task_status')
          ? 'Database migration 0050_zoho_records_parity.sql is required for the upgraded Tasks view.'
          : 'Please try again.'}
      </Notice>
    );
  }

  const rawRows = (data ?? []) as {
    id: string; title: string; due_date: string; status: string; task_status?: string; priority?: string;
    outcome: string | null; lead_id: string | null; contact_id: string | null; deal_id: string | null; owner_id: string; tags?: string[];
  }[];

  const leadIds = [...new Set(rawRows.map(r => r.lead_id).filter(Boolean) as string[])];
  const contactIds = [...new Set(rawRows.map(r => r.contact_id).filter(Boolean) as string[])];
  const dealIds = [...new Set(rawRows.map(r => r.deal_id).filter(Boolean) as string[])];

  const [leadNames, contactNames, dealNames] = await Promise.all([
    leadIds.length ? ctx.db.from('crm_lead_list').select('id, full_name').eq('organization_id', ctx.organizationId).in('id', leadIds) : Promise.resolve({ data: [] }),
    contactIds.length ? ctx.db.from('crm_contact_list').select('id, full_name').eq('organization_id', ctx.organizationId).in('id', contactIds) : Promise.resolve({ data: [] }),
    dealIds.length ? ctx.db.from('deals').select('id, title').eq('organization_id', ctx.organizationId).in('id', dealIds) : Promise.resolve({ data: [] }),
  ]);

  const lm = new Map((leadNames.data ?? []).map(x => [x.id, x.full_name]));
  const cm = new Map((contactNames.data ?? []).map(x => [x.id, x.full_name]));
  const dm = new Map((dealNames.data ?? []).map(x => [x.id, x.title]));

  const rows: TaskRowView[] = rawRows.map(t => {
    const relatedHref = t.lead_id ? `/work/leads/${t.lead_id}` : t.contact_id ? `/work/contacts/${t.contact_id}` : t.deal_id ? `/work/deals/${t.deal_id}` : null;
    const relatedName = t.lead_id ? (lm.get(t.lead_id) ?? 'Lead') : t.contact_id ? (cm.get(t.contact_id) ?? 'Contact') : t.deal_id ? (dm.get(t.deal_id) ?? 'Deal') : null;
    const relatedType = t.lead_id ? 'Lead' : t.contact_id ? 'Contact' : t.deal_id ? 'Deal' : null;
    return {
      id: t.id,
      title: t.title,
      dueDate: t.due_date,
      dueLabel: fmt(t.due_date),
      late: t.status === 'open' && t.due_date < today,
      status: t.status,
      taskStatus: t.task_status ?? (t.status === 'done' ? 'completed' : 'not_started'),
      priority: t.priority ?? 'normal',
      outcome: t.outcome,
      ownerName: ownerMap.get(t.owner_id) ?? 'Member',
      relatedHref,
      relatedName,
      relatedType,
      tags: Array.isArray(t.tags) ? t.tags : [],
    };
  });

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  const makeQs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string> = { view, scope, mode, q, priority, taskStatus, owner: ownerFilter, dueFrom, dueTo, page: String(page) };
    for (const [k, v] of Object.entries({ ...base, ...patch })) {
      if (v && !(k === 'page' && v === '1') && !(k === 'mode' && v === 'list') && !(k === 'scope' && v === 'mine')) p.set(k, v);
    }
    return p.toString();
  };
  const link = (patch: Record<string, string | null>) => {
    const s = makeQs(patch);
    return s ? `/tasks?${s}` : '/tasks';
  };
  const currentQuery = makeQs({ page: null });

  const presets = [
    { label: 'To do', href: link({ view: 'open', page: '1' }), active: view === 'open' },
    { label: 'Today', href: link({ view: 'today', page: '1' }), active: view === 'today' },
    { label: 'Late', href: link({ view: 'overdue', page: '1' }), active: view === 'overdue' },
    { label: 'High Priority', href: link({ view: 'high', page: '1' }), active: view === 'high' },
    { label: 'Done', href: link({ view: 'done', page: '1' }), active: view === 'done' },
    { label: 'All Tasks', href: link({ view: 'all', page: '1' }), active: view === 'all' },
  ];

  const filterCount = [q, priority, taskStatus, ownerFilter, dueFrom, dueTo].filter(Boolean).length;

  return (
    <div className="stack">
      <PageHeader
        title="Tasks"
        badge={<span className="muted">{total.toLocaleString()} {view === 'done' ? 'completed' : view === 'overdue' ? 'late' : view === 'today' ? 'for today' : 'tasks'}</span>}
        actions={
          <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <nav className="seg" aria-label="View mode">
              <Link href={link({ mode: 'list', page: '1' })} aria-current={mode === 'list' ? 'page' : undefined}>List</Link>
              <Link href={link({ mode: 'kanban', page: '1' })} aria-current={mode === 'kanban' ? 'page' : undefined}>Kanban</Link>
            </nav>
            {manager && (
              <nav className="seg" aria-label="Whose to-dos">
                <Link href={link({ scope: 'mine', page: '1' })} aria-current={scope === 'mine' ? 'page' : undefined}>Mine</Link>
                <Link href={link({ scope: 'all', page: '1' })} aria-current={scope === 'all' ? 'page' : undefined}>Everyone</Link>
              </nav>
            )}
          </span>
        }
      />

      <details className="card">
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>+ Create Task</summary>
        <div style={{ marginTop: 12 }}>
          <ActionForm action={createTaskV2Action} submit="Create Task" resetOnSuccess>
            <div className="grid2">
              <label className="field"><span>Subject *</span><input className="input" name="title" required maxLength={200} placeholder="e.g. Call back about proposal" /></label>
              <label className="field"><span>Due date *</span><input className="input" name="dueDate" type="date" defaultValue={today} required /></label>
              <label className="field">
                <span>Priority</span>
                <select className="input" name="priority" defaultValue="normal">
                  <option value="highest">Highest</option>
                  <option value="high">High</option>
                  <option value="normal">Normal</option>
                  <option value="low">Low</option>
                </select>
              </label>
              <label className="field">
                <span>Status</span>
                <select className="input" name="taskStatus" defaultValue="not_started">
                  <option value="not_started">Not Started</option>
                  <option value="in_progress">In Progress</option>
                  <option value="waiting">Waiting</option>
                  <option value="deferred">Deferred</option>
                </select>
              </label>
              <label className="field">
                <span>Related Lead (optional)</span>
                <select className="input" name="leadId" defaultValue="">
                  <option value="">None</option>
                  {recentLeads.map(l => <option key={l.id} value={l.id}>{l.full_name}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Related Contact (optional)</span>
                <select className="input" name="contactId" defaultValue="">
                  <option value="">None</option>
                  {recentContacts.map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}
                </select>
              </label>
              {manager && (
                <label className="field">
                  <span>Task Owner</span>
                  <select className="input" name="ownerId" defaultValue={ctx.userId}>
                    {members.map(m => <option key={m.userId} value={m.userId}>{m.email.split('@')[0]}</option>)}
                  </select>
                </label>
              )}
              <label className="field">
                <span>Repeat</span>
                <select className="input" name="repeatRule" defaultValue="">
                  <option value="">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
            </div>
            <label className="field"><span>Tags (comma separated)</span><input className="input" name="tags" placeholder="Follow-up, Urgent" /></label>
            <label className="field"><span>Description</span><textarea className="input" name="description" rows={2} maxLength={4000} /></label>
          </ActionForm>
        </div>
      </details>

      <SavedViewsBar
        module="tasks"
        basePath="/tasks"
        presets={presets}
        customViews={customViews}
        currentQuery={currentQuery}
        currentUserId={ctx.userId}
        manager={manager}
      />

      <div className="lf-grid" style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', gap: 14, alignItems: 'start' }}>
        <aside className="card stack" style={{ padding: 14, gap: 10 }} aria-label="Filter tasks">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <strong className="small">Filter Tasks by {filterCount > 0 && <span className="count">{filterCount}</span>}</strong>
            {filterCount > 0 && <Link href="/tasks" className="small">Reset</Link>}
          </div>
          <form method="get" action="/tasks" className="stack" style={{ gap: 10 }}>
            <input type="hidden" name="view" value={view} />
            {scope === 'all' && <input type="hidden" name="scope" value="all" />}
            {mode === 'kanban' && <input type="hidden" name="mode" value="kanban" />}
            <label className="field small">
              <span>Subject</span>
              <input className="input sm" name="q" defaultValue={q} placeholder="Search tasks..." />
            </label>
            <label className="field small">
              <span>Priority</span>
              <select className="input sm" name="priority" defaultValue={priority}>
                <option value="">Any priority</option>
                <option value="highest">Highest</option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label className="field small">
              <span>Status</span>
              <select className="input sm" name="taskStatus" defaultValue={taskStatus}>
                <option value="">Any status</option>
                <option value="not_started">Not Started</option>
                <option value="in_progress">In Progress</option>
                <option value="waiting">Waiting</option>
                <option value="deferred">Deferred</option>
                <option value="completed">Completed</option>
              </select>
            </label>
            {manager && (
              <label className="field small">
                <span>Owner</span>
                <select className="input sm" name="owner" defaultValue={ownerFilter}>
                  <option value="">Any owner</option>
                  {members.map(m => <option key={m.userId} value={m.userId}>{m.email.split('@')[0]}</option>)}
                </select>
              </label>
            )}
            <label className="field small"><span>Due from</span><input className="input sm" type="date" name="dueFrom" defaultValue={dueFrom} /></label>
            <label className="field small"><span>Due to</span><input className="input sm" type="date" name="dueTo" defaultValue={dueTo} /></label>
            <button className="btn primary sm" type="submit">Apply filters</button>
          </form>
        </aside>

        <div className="stack">
          {rows.length === 0 ? (
            <div className="card empty-state">
              <strong>No tasks match these filters</strong>
              <p>Use “+ Create Task” above to add a follow-up task.</p>
            </div>
          ) : (
            <TasksBoard
              rows={rows}
              mode={mode}
              manager={manager}
              owners={members.map(m => ({ id: m.userId, label: m.email.split('@')[0] }))}
            />
          )}
          {mode === 'list' && pages > 1 && (
            <nav className="pager" aria-label="Pages">
              <span>Page {page} of {pages}</span>
              <span className="row">
                <Link className="btn" aria-disabled={page <= 1} href={link({ page: String(Math.max(1, page - 1)) })}>Previous</Link>
                <Link className="btn" aria-disabled={page >= pages} href={link({ page: String(Math.min(pages, page + 1)) })}>Next</Link>
              </span>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
