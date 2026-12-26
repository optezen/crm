import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../lib/crm/context';
import { isManager, listLeads, listMembers, stageCounts } from '../../../../lib/crm/service';
import { leadFilterCount, leadListHref, localDay, parseListParams } from '../../../../lib/crm/validate';
import { PAGE_SIZE, SOURCE_LABEL, type LeadListParams } from '../../../../lib/crm/types';
import { LeadsTable } from '../../../../components/crm/LeadsTable';
import { FilterTools, LeadFilterBar } from '../../../../components/crm/LeadFilterBar';
import { ModuleBar } from '../../../../components/crm/ModuleBar';
import { SavedViewsBar, type SavedViewItem } from '../../../../components/crm/SavedViewsBar';
import { Menu } from '../../../../components/ui/Menu';
import { Notice } from '../../../../components/ui/Notice';

const SORTS: [string, string | null, string | null][] = [['Newest first', null, null], ['Oldest first', 'created', 'asc'], ['Name A to Z', 'name', 'asc'], ['Name Z to A', 'name', 'desc'], ['Recently updated', 'updated', 'desc'], ['Next to-do first', 'due', 'asc']];
type SP = Promise<Record<string, string | string[] | undefined>>;
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); if (m < 60) return `${m || 1}m ago`; if (m < 1440) return `${Math.round(m / 60)}h ago`; const d = Math.round(m / 1440); return d < 30 ? `${d}d ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };

export default async function Leads({ searchParams }: { searchParams: SP }) {
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  const params = parseListParams(await searchParams, ctx.stages);
  const [res, mem, counts, viewsRes] = await Promise.all([
    listLeads(ctx, params),
    listMembers(ctx),
    stageCounts(ctx),
    ctx.db.from('saved_views').select('id, name, query_string, is_shared, created_by').eq('organization_id', ctx.organizationId).eq('module', 'leads').order('created_at'),
  ]);
  const customViews = (viewsRes.data ?? []) as SavedViewItem[];
  if (!res.ok) return <Notice title="Leads could not be loaded">{res.error}</Notice>;
  const members = mem.ok ? mem.value : [];
  const manager = isManager(ctx.role);
  const today = localDay(new Date(), ctx.timeZone);
  const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
  const stamp = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: ctx.timeZone ?? 'UTC', day: 'numeric', month: 'short', ...(localDay(new Date(iso), ctx.timeZone).slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }), hour: '2-digit', minute: '2-digit' });
  // next open to-do, coloured like a traffic light: red is late, orange is today, green is coming up
  const chip = (d: string | null | undefined) => !d ? null : { text: d === today ? 'Today' : short(d), tone: d < today ? 'late' : d === today ? 'today' : 'later' };
  const label = (m: { userId: string; email: string }) => m.userId === ctx.userId ? 'Me' : m.email;
  const who = (id: string | null) => id === null ? 'Unassigned' : id === ctx.userId ? 'Me' : members.find(m => m.userId === id)?.email.split('@')[0]!.replace(/^./, c => c.toUpperCase()) ?? 'Former member';
  const { rows, total, page, pageCount } = res.value;
  // before migration 0047 the list has no next_due column: read the next to-do per lead on this page instead (one query)
  if (rows.some(r => r.nextDue === undefined)) { const t = await ctx.db.from('tasks').select('lead_id, due_date').eq('organization_id', ctx.organizationId).eq('status', 'open').in('lead_id', rows.map(r => r.id)).order('due_date'); const first = new Map<string, string>(); for (const x of t.data ?? []) if (!first.has(x.lead_id)) first.set(x.lead_id, x.due_date); for (const r of rows) r.nextDue = first.get(r.id) ?? null; }
  const qs = (o: Record<string, string | string[] | number | null | undefined>) => leadListHref(params, o);
  const n = leadFilterCount(params), filtered = Boolean(params.q || params.assignee || n);
  const sum = Object.values(counts.ok ? counts.value : {}).reduce((a, b) => a + b, 0);
  const sortHref = (k: 'name' | 'updated') => qs({ sort: k, dir: params.sort === k && params.dir === 'asc' ? null : params.dir === 'desc' && params.sort === k ? 'asc' : k === 'name' ? 'asc' : null, page: null });
  const exportHref = `/work/leads/export${qs({ page: null }).slice('/work/leads'.length)}`;
  const sorted = SORTS.find(([, k, d]) => (params.sort ?? 'created') === (k ?? 'created') && (params.dir ?? 'desc') === (d ?? 'desc')) ?? SORTS[0]!;
  // saved views: each is one filter on its own, the same as ticking it in the panel
  const clear = { stage: null, source: null, assignee: null, todo: null, calls: null, converted: null, followup: null, tag: null, campaign: null, email: null, phone: null, createdFrom: null, createdTo: null, updatedFrom: null, updatedTo: null, page: null };
  const only = (k: keyof LeadListParams, v: string) => params[k] === v && n + (params.assignee ? 1 : 0) === 1;
  const views: [string, Record<string, string>, boolean][] = [['My leads', { assignee: 'me' }, only('assignee', 'me')], ...(manager ? [['Nobody yet', { assignee: 'unassigned' }, only('assignee', 'unassigned')] as [string, Record<string, string>, boolean]] : []),
    ['Late to-dos', { todo: 'late' }, only('todo', 'late')], ['To-do today', { todo: 'today' }, only('todo', 'today')], ['Never called', { calls: 'never' }, only('calls', 'never')], ['Became a deal', { converted: 'yes' }, only('converted', 'yes')]];
  return <div className="stack">
    <ModuleBar title="Leads" meta={`${total.toLocaleString('en-IN')} ${filtered ? (total === 1 ? 'match' : 'matches') : total === 1 ? 'record' : 'records'}`} view="list" actions={<><Link className="btn" href="/work/leads/import">Import</Link>{manager && <Link className="btn" href="/builder/connections">Connect website</Link>}{manager && <a className="btn" href={exportHref}>Export</a>}<Link className="btn primary" href="/work/leads/new">New lead</Link></>} />

    <SavedViewsBar
      module="leads"
      basePath="/work/leads"
      presets={[
        { label: `All leads${counts.ok ? ` (${sum.toLocaleString('en-IN')})` : ''}`, href: qs(clear), active: !filtered },
        ...views.map(([l, v, cur]) => ({ label: l, href: qs({ ...clear, ...v }), active: cur && !params.q })),
      ]}
      customViews={customViews}
      currentQuery={qs({ page: null }).slice('/work/leads'.length).replace(/^\?/, '')}
      currentUserId={ctx.userId}
      manager={manager}
    />

    <LeadFilterBar params={params} members={members} currentUserId={ctx.userId} timeZone={ctx.timeZone ?? 'UTC'} stages={[...ctx.stages]} counts={counts.ok ? counts.value : null}>
      <LeadsTable lead={<FilterTools />} range={`${((page - 1) * PAGE_SIZE + 1).toLocaleString('en-IN')} to ${Math.min(page * PAGE_SIZE, total).toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`}
        tools={<Menu buttonClass="btn quiet sm" summary={<span>Sort<span className="lt-sortname">: {sorted[0]}</span></span>}>{SORTS.map(([l, k, d]) => <Link key={l} href={qs({ sort: k, dir: d, page: null })} aria-current={l === sorted[0] ? 'true' : undefined}>{l}</Link>)}</Menu>}
        empty={<div className="empty-state"><strong>{filtered ? 'No leads match these filters' : 'No leads yet'}</strong><p>{filtered ? 'Change the search or clear the filters.' : 'Add your first lead, or import a spreadsheet.'}</p>{filtered ? <Link className="btn" href="/work/leads">Clear filters</Link> : <Link className="btn primary" href="/work/leads/new">New lead</Link>}</div>}
        footer={pageCount > 1 ? <nav className="row" aria-label="Pages" style={{ gap: 6 }}><span>Page {page} of {pageCount}</span><Link className="btn sm" aria-disabled={page <= 1} href={qs({ page: Math.max(1, page - 1) })}>Previous</Link><Link className="btn sm" aria-disabled={page >= pageCount} href={qs({ page: Math.min(pageCount, page + 1) })}>Next</Link></nav> : null}
        sort={{ by: params.sort ?? 'created', dir: params.dir ?? 'desc', name: sortHref('name'), updated: sortHref('updated') }} stages={[...ctx.stages]} manager={manager} owners={members.map(m => ({ id: m.userId, label: label(m) }))}
        rows={rows.map(r => ({ id: r.id, name: r.fullName, summary: r.summary, phone: r.phone, email: r.email, hidden: r.contactHidden, stage: r.stage, source: SOURCE_LABEL[r.source], owner: who(r.assignedTo), ago: ago(r.updatedAt), tasks: r.openTasks, due: chip(r.nextDue),
          tags: r.tags, calls: r.callAttempts, lastCall: r.lastCalledAt ? stamp(r.lastCalledAt) : null, campaign: r.utm?.campaign, ad: r.utm?.content, created: short(localDay(new Date(r.createdAt), ctx.timeZone)) }))} />
    </LeadFilterBar>
  </div>;
}
