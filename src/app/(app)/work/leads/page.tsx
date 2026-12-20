import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../lib/crm/context';
import { isManager, listLeads, listMembers, stageCounts } from '../../../../lib/crm/service';
import { localDay, parseListParams } from '../../../../lib/crm/validate';
import { LEAD_SOURCES, PAGE_SIZE, SOURCE_LABEL } from '../../../../lib/crm/types';
import { LeadsTable } from '../../../../components/crm/LeadsTable';
import { ModuleBar } from '../../../../components/crm/ModuleBar';
import { Icon } from '../../../../components/ui/Icon';
import { Menu } from '../../../../components/ui/Menu';
import { Notice } from '../../../../components/ui/Notice';

const SORTS: [string, string | null, string | null][] = [['Newest first', null, null], ['Oldest first', 'created', 'asc'], ['Name A to Z', 'name', 'asc'], ['Name Z to A', 'name', 'desc'], ['Recently updated', 'updated', 'desc']];
type SP = Promise<Record<string, string | string[] | undefined>>;
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); if (m < 60) return `${m || 1}m ago`; if (m < 1440) return `${Math.round(m / 60)}h ago`; const d = Math.round(m / 1440); return d < 30 ? `${d}d ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };

export default async function Leads({ searchParams }: { searchParams: SP }) {
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  const params = parseListParams(await searchParams, ctx.stages);
  const [res, mem, counts] = await Promise.all([listLeads(ctx, params), listMembers(ctx), stageCounts(ctx)]);
  if (!res.ok) return <Notice title="Leads could not be loaded">{res.error}</Notice>;
  const members = mem.ok ? mem.value : [];
  const manager = isManager(ctx.role);
  // next open follow-up per lead on this page (one query), shown as a chip like "Today" / "Nov 26"
  const due = new Map<string, string>();
  if (res.value.rows.length) { const t = await ctx.db.from('tasks').select('lead_id, due_date').eq('organization_id', ctx.organizationId).eq('status', 'open').in('lead_id', res.value.rows.map(r => r.id)).order('due_date'); for (const x of t.data ?? []) if (!due.has(x.lead_id)) due.set(x.lead_id, x.due_date); }
  const today = localDay(new Date(), ctx.timeZone);
  const chip = (id: string) => { const d = due.get(id); if (!d) return null; return { text: d === today ? 'Today' : d < today ? 'Overdue' : new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }), tone: d < today ? 'late' : d === today ? 'today' : 'later' }; };
  const label = (m: { userId: string; email: string }) => m.userId === ctx.userId ? 'Me' : m.email;
  const who = (id: string | null) => id === null ? 'Unassigned' : id === ctx.userId ? 'Me' : members.find(m => m.userId === id)?.email ?? 'Former member';
  const { rows, total, page, pageCount } = res.value;
  const qs = (o: Record<string, string | number | null | undefined>) => { const u = new URLSearchParams(); const all = { q: params.q, stage: params.stage, source: params.source, assignee: params.assignee, email: params.email, phone: params.phone, followup: params.followup, createdFrom: params.createdFrom, createdTo: params.createdTo, updatedFrom: params.updatedFrom, updatedTo: params.updatedTo, sort: params.sort === 'created' ? null : params.sort, dir: params.dir === 'asc' ? 'asc' : null, ...o }; for (const [k, v] of Object.entries(all)) if (v) u.set(k, String(v)); const s = u.toString(); return `/work/leads${s ? `?${s}` : ''}`; };
  const filtered = Boolean(params.q || params.stage || params.source || params.assignee || params.email || params.phone || params.followup || params.createdFrom || params.createdTo || params.updatedFrom || params.updatedTo);
  const sum = Object.values(counts.ok ? counts.value : {}).reduce((a, b) => a + b, 0);
  const sortHref = (k: 'name' | 'updated') => qs({ sort: k, dir: params.sort === k && params.dir === 'asc' ? null : params.dir === 'desc' && params.sort === k ? 'asc' : k === 'name' ? 'asc' : null, page: null });
  const exportHref = `/work/leads/export${qs({}).slice('/work/leads'.length)}`;
  const advanced = [params.email, params.phone, params.followup, params.createdFrom, params.createdTo, params.updatedFrom, params.updatedTo].filter(Boolean).length;
  const sorted = SORTS.find(([, k, d]) => (params.sort ?? 'created') === (k ?? 'created') && (params.dir ?? 'desc') === (d ?? 'desc')) ?? SORTS[0]!;
  const pick = (name: string, label: string, value: string | null | undefined, options: [string, string][]) => <div className="field"><label htmlFor={`f-${name}`}>{label}</label><select id={`f-${name}`} name={name} className="input" defaultValue={value ?? ''}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>;
  const range = (title: string, from: string, to: string, a?: string | null, b?: string | null) => <fieldset><legend>{title}</legend><div className="inline" style={{ flexWrap: 'nowrap' }}><div className="field"><label htmlFor={`f-${from}`}>From</label><input id={`f-${from}`} className="input" type="date" name={from} defaultValue={a ?? ''} /></div><div className="field"><label htmlFor={`f-${to}`}>To</label><input id={`f-${to}`} className="input" type="date" name={to} defaultValue={b ?? ''} /></div></div></fieldset>;
  return <div className="stack">
    <ModuleBar title="Leads" meta={`${total} ${filtered ? (total === 1 ? 'match' : 'matches') : total === 1 ? 'record' : 'records'}`} view="list" actions={<><Link className="btn" href="/work/leads/import">Import</Link>{manager && <a className="btn" href={exportHref}>Export</a>}<Link className="btn primary" href="/work/leads/new">New lead</Link></>} />

    <nav className="tabs" aria-label="Saved views and stages">
      <Link href={qs({ stage: null, assignee: null, page: null })} aria-current={!params.stage && !params.assignee ? 'page' : undefined}>All{counts.ok && <span>{sum}</span>}</Link>
      <Link href={qs({ assignee: 'me', stage: null, page: null })} aria-current={params.assignee === 'me' && !params.stage ? 'page' : undefined}>My leads</Link>
      {manager && <Link href={qs({ assignee: 'unassigned', stage: null, page: null })} aria-current={params.assignee === 'unassigned' && !params.stage ? 'page' : undefined}>Unassigned</Link>}
      {ctx.stages.map(s => <Link key={s} href={qs({ stage: s, page: null })} aria-current={params.stage === s ? 'page' : undefined}>{s}{counts.ok && <span>{counts.value[s] ?? 0}</span>}</Link>)}
    </nav>

      <form method="get" className="toolbar" role="search" aria-label="Filter leads">
        {params.stage && <input type="hidden" name="stage" value={params.stage} />}
        {params.sort && params.sort !== 'created' && <input type="hidden" name="sort" value={params.sort} />}
        {params.dir === 'asc' && <input type="hidden" name="dir" value="asc" />}
        <input name="q" type="search" className="input" aria-label="Search leads" defaultValue={params.q} placeholder="Name, phone or email" />
        <select name="assignee" className="input" aria-label="Owner" defaultValue={params.assignee ?? ''}>
          <option value="">Any owner</option><option value="me">Me</option><option value="unassigned">Unassigned</option>
          {members.filter(m => m.userId !== ctx.userId).map(m => <option key={m.userId} value={m.userId}>{m.email}</option>)}</select>
        <select name="source" className="input" aria-label="Source" defaultValue={params.source ?? ''}><option value="">Any source</option>{LEAD_SOURCES.map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select>
        <Menu align="left" panel summary={<><Icon name="filter" size={16} />More filters{advanced > 0 && ` (${advanced})`}</>}>
          {pick('followup', 'Follow-ups', params.followup, [['', 'Any'], ['open', 'Has an open follow-up'], ['none', 'No open follow-up']])}
          {pick('email', 'Email', params.email, [['', 'Any'], ['present', 'Has email'], ['missing', 'No visible email']])}
          {pick('phone', 'Phone', params.phone, [['', 'Any'], ['present', 'Has phone'], ['missing', 'No visible phone']])}
          {range('Created', 'createdFrom', 'createdTo', params.createdFrom, params.createdTo)}
          {range('Modified', 'updatedFrom', 'updatedTo', params.updatedFrom, params.updatedTo)}
          <span className="hint">Dates use the {ctx.timeZone} time zone.</span>
          <button type="submit" className="btn primary">Apply filters</button>
        </Menu>
        <button type="submit" className="btn">Apply</button>
        {filtered && <Link className="btn quiet" href="/work/leads">Clear</Link>}
      </form>

    {rows.length === 0
      ? <div className="empty-state card"><strong>{filtered ? 'No leads match these filters' : 'No leads yet'}</strong><p>{filtered ? 'Change the search or clear the filters.' : 'Add your first lead, or import a spreadsheet.'}</p>{filtered ? <Link className="btn" href="/work/leads">Clear filters</Link> : <Link className="btn primary" href="/work/leads/new">New lead</Link>}</div>
      : <LeadsTable range={`${(page - 1) * PAGE_SIZE + 1} to ${Math.min(page * PAGE_SIZE, total)} of ${total}`} tools={<Menu buttonClass="btn quiet sm" summary={`Sort: ${sorted[0]}`}>{SORTS.map(([l, k, d]) => <Link key={l} href={qs({ sort: k, dir: d, page: null })} aria-current={l === sorted[0] ? 'true' : undefined}>{l}</Link>)}</Menu>} sort={{ by: params.sort ?? 'created', dir: params.dir ?? 'desc', name: sortHref('name'), updated: sortHref('updated') }} stages={[...ctx.stages]} manager={manager} owners={members.map(m => ({ id: m.userId, label: label(m) }))}
          rows={rows.map(r => ({ id: r.id, name: r.fullName, summary: r.summary, phone: r.phone, email: r.email, hidden: r.contactHidden, stage: r.stage, source: SOURCE_LABEL[r.source], owner: who(r.assignedTo), ago: ago(r.updatedAt), tasks: r.openTasks, due: chip(r.id) }))} />}
    {pageCount > 1 && <nav className="pager" aria-label="Pages"><span>Page {page} of {pageCount}</span><span className="row"><Link className="btn" aria-disabled={page <= 1} href={qs({ page: Math.max(1, page - 1) })}>Previous</Link><Link className="btn" aria-disabled={page >= pageCount} href={qs({ page: Math.min(pageCount, page + 1) })}>Next</Link></span></nav>}
  </div>;
}
