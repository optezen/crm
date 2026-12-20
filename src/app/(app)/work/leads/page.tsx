import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../lib/crm/context';
import { isManager, listLeads, listMembers, stageCounts } from '../../../../lib/crm/service';
import { localDay, parseListParams } from '../../../../lib/crm/validate';
import { LEAD_SOURCES, PAGE_SIZE, SOURCE_LABEL } from '../../../../lib/crm/types';
import { LeadsTable } from '../../../../components/crm/LeadsTable';
import { ModuleBar } from '../../../../components/crm/ModuleBar';
import { Notice } from '../../../../components/ui/Notice';

const SORTS: [string, string | null, string | null][] = [['Newest first', null, null], ['Oldest first', 'created', 'asc'], ['Name A–Z', 'name', 'asc'], ['Name Z–A', 'name', 'desc'], ['Recently updated', 'updated', 'desc']];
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
  return <div className="stack lt-page" style={{ gap: 14 }}>
    <ModuleBar title="Leads" meta={`${total} ${total === 1 ? 'record' : 'records'}${filtered ? ' match' : ''}`} view="list" actions={<><Link className="btn" href="/work/leads/import">Import</Link>{manager && <a className="btn" href={exportHref}>Export</a>}<Link className="btn primary" href="/work/leads/new">+ Create Lead</Link></>} />

    {/* Zoho-style Saved Views & Stage Tabs */}
    <nav className="tabs" aria-label="Saved views and stages">
      <Link href={qs({ stage: null, assignee: null, page: null })} aria-current={!params.stage && !params.assignee ? 'page' : undefined}>All Leads{counts.ok && <span>{sum}</span>}</Link>
      <Link href={qs({ assignee: 'me', stage: null, page: null })} aria-current={params.assignee === 'me' && !params.stage ? 'page' : undefined}>My Leads</Link>
      {manager && <Link href={qs({ assignee: 'unassigned', stage: null, page: null })} aria-current={params.assignee === 'unassigned' && !params.stage ? 'page' : undefined}>Unassigned</Link>}
      {ctx.stages.map(s => <Link key={s} href={qs({ stage: s, page: null })} aria-current={params.stage === s ? 'page' : undefined}>{s}{counts.ok && <span>{counts.value[s] ?? 0}</span>}</Link>)}
    </nav>

    {/* Zoho-style 2-Pane Workspace: Left "Filter Leads by" Panel + Right High-Density Data Grid */}
    <div className="lead-workspace">
      <aside id="lead-filters" className="card stack lead-filter-panel" aria-label="Filter Leads by">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13.5 }}>Filter Leads by</strong>
          {filtered && <Link href="/work/leads" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>Reset</Link>}
        </div>
        <form method="get" className="stack" style={{ gap: 10 }}>
          {params.sort && params.sort !== 'created' && <input type="hidden" name="sort" value={params.sort} />}
          {params.dir === 'asc' && <input type="hidden" name="dir" value="asc" />}
          <input name="q" type="search" className="input" aria-label="Search leads" defaultValue={params.q} placeholder="Search name, phone, email…" />
          <label className="field">
            <span>Lead stage</span>
            <select name="stage" className="input" defaultValue={params.stage ?? ''}>
              <option value="">Any stage</option>
              {ctx.stages.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="field" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>Lead Owner</span>
            <select name="assignee" className="input" defaultValue={params.assignee ?? ''}>
              <option value="">Any owner</option>
              <option value="me">Me</option>
              <option value="unassigned">Unassigned</option>
              {members.filter(m => m.userId !== ctx.userId).map(m => <option key={m.userId} value={m.userId}>{m.email}</option>)}
            </select>
          </label>
          <label className="field" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>Lead Source</span>
            <select name="source" className="input" defaultValue={params.source ?? ''}>
              <option value="">Any source</option>
              {LEAD_SOURCES.map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
            </select>
          </label>
          <details className="lead-advanced" open={Boolean(params.email || params.phone || params.followup || params.createdFrom || params.createdTo || params.updatedFrom || params.updatedTo) || undefined}>
            <summary>More filters</summary>
            <div className="stack">
              <label className="field"><span>Email availability</span><select name="email" className="input" defaultValue={params.email ?? ''}><option value="">Any</option><option value="present">Has email</option><option value="missing">No visible email</option></select></label>
              <label className="field"><span>Phone availability</span><select name="phone" className="input" defaultValue={params.phone ?? ''}><option value="">Any</option><option value="present">Has phone</option><option value="missing">No visible phone</option></select></label>
              <label className="field"><span>Follow-ups</span><select name="followup" className="input" defaultValue={params.followup ?? ''}><option value="">Any</option><option value="open">Open follow-ups</option><option value="none">No open follow-ups</option></select></label>
              <fieldset><legend>Created date · {ctx.timeZone}</legend>
                <label className="field"><span>From</span><input className="input" type="date" name="createdFrom" defaultValue={params.createdFrom ?? ''} /></label>
                <label className="field"><span>Through</span><input className="input" type="date" name="createdTo" defaultValue={params.createdTo ?? ''} /></label>
              </fieldset>
              <fieldset><legend>Modified date · {ctx.timeZone}</legend>
                <label className="field"><span>From</span><input className="input" type="date" name="updatedFrom" defaultValue={params.updatedFrom ?? ''} /></label>
                <label className="field"><span>Through</span><input className="input" type="date" name="updatedTo" defaultValue={params.updatedTo ?? ''} /></label>
              </fieldset>
            </div>
          </details>
          <button type="submit" className="btn primary" style={{ width: '100%' }}>Apply Filters</button>
        </form>
        <div style={{ borderTop: '1px solid #e9e5f8', paddingTop: 10 }} className="stack">
          <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Sort By</span>
          <div className="stack" style={{ gap: 4 }}>
            {SORTS.map(([l, k, d]) => (
              <Link
                key={l}
                href={qs({ sort: k, dir: d, page: null })}
                className={`lead-sort${(params.sort ?? 'created') === (k ?? 'created') && (params.dir ?? 'desc') === (d ?? 'desc') ? ' is-active' : ''}`}
              >
                {l}
              </Link>
            ))}
          </div>
        </div>
      </aside>

      <div className="stack" style={{ gap: 12, minWidth: 0 }}>
        <div className="lead-results-heading">
          <strong>Lead records</strong>
          <form method="get" className="lead-quick-filters">
            {Object.entries({ q: params.q, assignee: params.assignee, email: params.email, phone: params.phone, followup: params.followup, createdFrom: params.createdFrom, createdTo: params.createdTo, updatedFrom: params.updatedFrom, updatedTo: params.updatedTo, sort: params.sort, dir: params.dir }).map(([key, value]) => value ? <input key={key} type="hidden" name={key} value={value} /> : null)}
            <select className="input" name="stage" aria-label="Filter table by stage" defaultValue={params.stage ?? ''}>
              <option value="">All stages</option>{ctx.stages.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select className="input" name="source" aria-label="Filter table by source" defaultValue={params.source ?? ''}>
              <option value="">All sources</option>{LEAD_SOURCES.map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
            </select>
            <button className="btn" type="submit">Apply</button>
          </form>
          <a className="btn" href="#lead-filters">More filters</a>
          {filtered && <Link className="btn" href="/work/leads">Clear filters</Link>}
        </div>
        {rows.length === 0
          ? <div className="empty-state card"><strong>{filtered ? 'No leads match.' : 'No leads yet.'}</strong><p className="muted">{filtered ? 'Try a different search or clear the filters.' : 'Add your first lead, or import a spreadsheet.'}</p><div className="row">{filtered ? <Link className="btn" href="/work/leads">Clear filters</Link> : <><Link className="btn primary" href="/work/leads/new">+ Create Lead</Link><Link className="btn" href="/work/leads/import">Import</Link></>}</div></div>
          : <LeadsTable sort={{ by: params.sort ?? 'created', dir: params.dir ?? 'desc', name: sortHref('name'), updated: sortHref('updated') }} stages={[...ctx.stages]} manager={manager} owners={members.map(m => ({ id: m.userId, label: label(m) }))}
              rows={rows.map(r => ({ id: r.id, name: r.fullName, summary: r.summary, phone: r.phone, email: r.email, hidden: r.contactHidden, stage: r.stage, source: SOURCE_LABEL[r.source], owner: who(r.assignedTo), ago: ago(r.updatedAt), tasks: r.openTasks, due: chip(r.id) }))} />}
        {rows.length > 0 && <nav className="lt-foot card" style={{ padding: '10px 14px' }} aria-label="Pagination"><span>Total Records: <strong>{total}</strong></span>
          <span className="row" style={{ gap: 8 }}>{page > 1 ? <Link className="btn" href={qs({ page: page - 1 })} aria-label="Previous page">←</Link> : <span className="btn" aria-hidden style={{ opacity: .35 }}>←</span>}
            <span>{(page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, total)}</span>
            {page < pageCount ? <Link className="btn" href={qs({ page: page + 1 })} aria-label="Next page">→</Link> : <span className="btn" aria-hidden style={{ opacity: .35 }}>→</span>}</span></nav>}
      </div>
    </div>
  </div>;
}
