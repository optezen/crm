import Link from 'next/link';
import { getCrmContext } from '../../../lib/crm/context';
import { listMembers } from '../../../lib/crm/service';
import { workspaceDate } from '../../../lib/ux/workspace-date';
import { ActionForm } from '../../../components/ui/ActionForm';
import { Notice } from '../../../components/ui/Notice';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SavedViewsBar, type SavedViewItem } from '../../../components/crm/SavedViewsBar';
import { ListFilters, ListFilterTools } from '../../../components/crm/ListFilters';
import { Field } from '../../../components/ui/Field';
import { FormDialog } from '../../../components/ui/FormDialog';
import { TASK_PRIORITIES, TASK_REPEATS, TASK_STATUSES, dueBucket, taskStatusOf } from '../../../lib/crm/task-labels';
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
      <Notice title="To-dos could not be loaded">
        {error.message.includes('priority') || error.message.includes('task_status')
          ? 'The database needs an update first. Ask whoever looks after it to apply migration 0050.'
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
      bucket: dueBucket(t.due_date, today, t.status === 'done'),
      status: t.status,
      taskStatus: taskStatusOf(t),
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
    { label: 'Important', href: link({ view: 'high', page: '1' }), active: view === 'high' },
    { label: 'Done', href: link({ view: 'done', page: '1' }), active: view === 'done' },
    { label: 'All', href: link({ view: 'all', page: '1' }), active: view === 'all' },
  ];


  const who = (m: (typeof members)[number]) => m.userId === ctx.userId ? 'Me' : m.email.split('@')[0]!;
  const noun = total === 1 ? 'to-do' : 'to-dos';

  return (
    <div className="stack">
      <PageHeader title="To-do" badge={<span className="muted">{total.toLocaleString('en-IN')} {noun}</span>} actions={<>
        {manager && <nav className="seg" aria-label="Whose to-dos">
          <Link href={link({ scope: 'mine', page: '1' })} aria-current={scope === 'mine' ? 'page' : undefined}>Mine</Link>
          <Link href={link({ scope: 'all', page: '1' })} aria-current={scope === 'all' ? 'page' : undefined}>Everyone</Link>
        </nav>}
        <nav className="seg" aria-label="List or board">
          <Link href={link({ mode: 'list', page: '1' })} aria-current={mode === 'list' ? 'page' : undefined}>List</Link>
          <Link href={link({ mode: 'kanban', page: '1' })} aria-current={mode === 'kanban' ? 'page' : undefined}>Board</Link>
        </nav>
        <FormDialog label="New to-do" title="New to-do">
          <ActionForm action={createTaskV2Action} submit="Add to-do" resetOnSuccess>
            <Field id="t-title" name="title" label="What to do" required maxLength={200} />
            <div className="form-grid">
              <Field id="t-due" name="dueDate" type="date" label="When" required defaultValue={today} />
              <div className="field"><label htmlFor="t-priority">Priority</label><select id="t-priority" className="input" name="priority" defaultValue="normal">{TASK_PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div className="field"><label htmlFor="t-lead">For which lead?</label><select id="t-lead" className="input" name="leadId" defaultValue=""><option value="">None</option>{recentLeads.map(l => <option key={l.id} value={l.id}>{l.full_name}</option>)}</select></div>
              {manager && <div className="field"><label htmlFor="t-owner">Who will do it?</label><select id="t-owner" className="input" name="ownerId" defaultValue={ctx.userId}>{members.map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>}
            </div>
            <details className="ld-more"><summary>More options</summary><div className="stack">
              <div className="form-grid">
                <div className="field"><label htmlFor="t-contact">For which contact?</label><select id="t-contact" className="input" name="contactId" defaultValue=""><option value="">None</option>{recentContacts.map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></div>
                <div className="field"><label htmlFor="t-repeat">Repeat</label><select id="t-repeat" className="input" name="repeatRule" defaultValue="">{TASK_REPEATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <div className="field"><label htmlFor="t-status">Status</label><select id="t-status" className="input" name="taskStatus" defaultValue="not_started">{TASK_STATUSES.filter(([k]) => k !== 'completed').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <Field id="t-tags" name="tags" label="Tags, separated by commas" />
              </div>
              <div className="field"><label htmlFor="t-desc">Notes</label><textarea id="t-desc" className="input" name="description" rows={2} maxLength={4000} /></div>
            </div></details>
          </ActionForm>
        </FormDialog>
      </>} />

      <SavedViewsBar module="tasks" basePath="/tasks" presets={presets} customViews={customViews} currentQuery={currentQuery} currentUserId={ctx.userId} manager={manager} />

      <ListFilters what="to-dos" path="/tasks" q={q} placeholder="Search to-dos" startClosed
        keep={{ view, scope: scope === 'all' ? 'all' : '', mode: mode === 'kanban' ? 'kanban' : '' }}
        clearHref={link({ priority: null, taskStatus: null, owner: null, dueFrom: null, dueTo: null, page: null })}
        groups={[
          { kind: 'pick', name: 'priority', title: 'Priority', value: priority, options: [['', 'Any'], ...TASK_PRIORITIES.map(([k, l]) => [k, l] as [string, string])] },
          { kind: 'pick', name: 'taskStatus', title: 'Status', value: taskStatus, options: [['', 'Any'], ...TASK_STATUSES.map(([k, l]) => [k, l] as [string, string])] },
          ...(manager ? [{ kind: 'select' as const, name: 'owner', title: 'Owner', value: ownerFilter, options: [['', 'Anyone'], ...members.map(m => [m.userId, who(m)])] as [string, string][] }] : []),
          { kind: 'dates', title: 'When', from: 'dueFrom', to: 'dueTo', a: dueFrom, b: dueTo },
        ]}>
        <TasksBoard rows={rows} mode={mode} manager={manager} showOwner={scope === 'all'} owners={members.map(m => ({ id: m.userId, label: who(m) }))}
          lead={<ListFilterTools />}
          range={mode === 'kanban' ? (total > rows.length ? `Showing the first ${rows.length} of ${total.toLocaleString('en-IN')}` : '') : total > 0 ? `Showing ${(page - 1) * PAGE + 1} to ${Math.min(total, page * PAGE)} of ${total.toLocaleString('en-IN')}` : ''}
          footer={mode === 'list' && pages > 1 ? <nav className="row" aria-label="Pages" style={{ gap: 6 }}><span>Page {page} of {pages}</span><Link className="btn sm" aria-disabled={page <= 1} href={link({ page: String(Math.max(1, page - 1)) })}>Previous</Link><Link className="btn sm" aria-disabled={page >= pages} href={link({ page: String(Math.min(pages, page + 1)) })}>Next</Link></nav> : null} />
      </ListFilters>
    </div>
  );
}
