import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { workspaceDate } from '../../../lib/ux/workspace-date';
import { Notice } from '../../../components/ui/Notice';
import { TaskDone } from '../../../components/ux/TaskDone';
import { PageHeader } from '../../../components/ui/PageHeader';

const PAGE = 25;
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
/** All of my follow-ups with a simple filter and paging. Managers can switch to everyone's (row-level security still decides what they may see). */
export default async function Tasks({ searchParams }: { searchParams: Promise<{ [k: string]: string | string[] | undefined }> }) {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null; const sp = await searchParams;
  const view = sp.view === 'overdue' ? 'overdue' : sp.view === 'done' ? 'done' : sp.view === 'today' ? 'today' : 'open'; const scope = sp.scope === 'all' && s.role !== 'employee' ? 'all' : 'mine'; const page = Math.max(1, Number(sp.page) || 1);
  const db = await supabaseServer(); const today = workspaceDate(s.config.operations?.appointments?.timezone ?? 'UTC');
  let q = db.from('tasks').select('id, title, due_date, status, outcome, lead_id, owner_id', { count: 'exact' }).eq('organization_id', s.organizationId);
  if (scope === 'mine') q = q.eq('owner_id', s.userId);
  q = view === 'done' ? q.eq('status', 'done') : view === 'overdue' ? q.eq('status', 'open').lt('due_date', today) : view === 'today' ? q.eq('status', 'open').eq('due_date', today) : q.eq('status', 'open');
  const { data, count, error } = await q.order('due_date', { ascending: view !== 'done' }).range((page - 1) * PAGE, page * PAGE - 1);
  if (error) return <Notice title="Tasks could not be loaded">Please try again.</Notice>;
  const rows = (data ?? []) as { id: string; title: string; due_date: string; status: string; outcome: string | null; lead_id: string }[];
  const ids = [...new Set(rows.map(r => r.lead_id))]; const nm = new Map<string, string>(); if (ids.length) for (const l of (await db.from('crm_lead_list').select('id, full_name').eq('organization_id', s.organizationId).in('id', ids)).data ?? []) nm.set(l.id, l.full_name);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (o: Record<string, string>) => `/tasks?${new URLSearchParams({ view, scope, ...o }).toString()}`;
  return <div className="stack">
    <PageHeader title="To-do" badge={<span className="muted">{count ?? 0} {view === 'done' ? 'finished' : view === 'overdue' ? 'late' : view === 'today' ? 'for today' : 'to do'}</span>} actions={s.role !== 'employee' && <nav className="seg" aria-label="Whose to-dos"><Link href={link({ scope: 'mine', page: '1' })} aria-current={scope === 'mine' ? 'page' : undefined}>Mine</Link><Link href={link({ scope: 'all', page: '1' })} aria-current={scope === 'all' ? 'page' : undefined}>Everyone</Link></nav>} />
    <nav className="tabs" aria-label="Filter to-dos">{(['open', 'today', 'overdue', 'done'] as const).map(v => <Link key={v} href={link({ view: v, page: '1' })} aria-current={v === view ? 'page' : undefined}>{v === 'open' ? 'To do' : v === 'today' ? 'Today' : v === 'overdue' ? 'Late' : 'Done'}</Link>)}</nav>
    {rows.length === 0 ? <div className="card empty-state"><strong>{view === 'open' ? 'Nothing to do' : view === 'today' ? 'Nothing for today' : view === 'overdue' ? 'Nothing is late' : 'Nothing finished yet'}</strong><p>You add to-dos from a lead.</p><Link className="btn" href="/work/leads">Go to leads</Link></div>
      : <div className="table-wrap" role="region" aria-label="To-dos" tabIndex={0}><table className="lt-table"><thead><tr><th scope="col">What to do</th><th scope="col">Lead</th><th scope="col">When</th><th scope="col">{view === 'done' ? 'What happened' : 'Finished?'}</th></tr></thead>
        <tbody>{rows.map(t => { const late = t.status === 'open' && t.due_date < today; return <tr key={t.id}><td><strong>{t.title}</strong></td><td><Link href={`/work/leads/${t.lead_id}`}>{nm.get(t.lead_id) ?? 'Lead'}</Link></td><td><span className={late ? 'due late' : undefined}>{fmt(t.due_date)}{late && view !== 'overdue' ? ', late' : ''}</span></td><td>{t.status === 'open' ? <TaskDone taskId={t.id} title={t.title} /> : t.outcome ?? <span className="muted">Open</span>}</td></tr>; })}</tbody></table></div>}
    {pages > 1 && <nav className="pager" aria-label="Pages"><span>Page {page} of {pages}</span><span className="row"><Link className="btn" aria-disabled={page <= 1} href={link({ page: String(Math.max(1, page - 1)) })}>Previous</Link><Link className="btn" aria-disabled={page >= pages} href={link({ page: String(Math.min(pages, page + 1)) })}>Next</Link></span></nav>}
  </div>;
}
