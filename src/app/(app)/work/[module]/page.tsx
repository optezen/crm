import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { getRecordsContext } from '../../../../lib/records/context';
import { listRecords } from '../../../../lib/records/service';
import { activeFields, findModule, formatValue, parseRecordListParams } from '../../../../lib/records/validate';
import { DataTable } from '../../../../components/ui/DataTable';
import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function ModulePage({ params, searchParams }: { params: Promise<{ module: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { module } = await params;
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const mod = s.config.modules.find(m => m.key === module && m.status === 'active');
  if (!mod) notFound(); // planned, hidden or unknown modules have no page
  const found = findModule(s.config, module);
  if (!found) return <div className="stack"><PageHeader title={mod.label} />
    <div className="card empty-state"><strong>No fields yet</strong><p>An owner or admin can add fields in Settings, Forms.</p></div></div>;
  const ctx = await getRecordsContext(); if (!ctx) return null;
  const { object } = found, fields = activeFields(object), sp = await searchParams;
  const p = parseRecordListParams(sp, object);
  const res = await listRecords(ctx, module, p);
  if (!res.ok) return <Notice title={`${mod.label} could not be loaded`}>{res.error}</Notice>;
  const { rows, total, page, pageCount } = res.value;
  const filterable = fields.filter(f => f.kind === 'choice' || f.kind === 'yes_no');
  const href = (n: number) => { const u = new URLSearchParams(); if (p.q) u.set('q', p.q); for (const [k, v] of Object.entries(p.filters)) u.set(`f_${k}`, v); if (n > 1) u.set('page', String(n)); const q = u.toString(); return `/work/${module}${q ? `?${q}` : ''}`; };
  const filtered = Boolean(p.q || Object.keys(p.filters).length);
  const cols = fields.slice(0, 5);
  return <div className="stack">
    <PageHeader title={mod.label} badge={<span className="muted">{total} {filtered ? (total === 1 ? 'match' : 'matches') : total === 1 ? 'record' : 'records'}</span>} actions={<>{fields.some(f => f.kind === 'choice') && <Link className="btn" href={`/work/${module}/board`}>Board</Link>}<Link className="btn primary" href={`/work/${module}/new`}>New record</Link></>} />
    <form className="toolbar" method="get" role="search" aria-label={`Filter ${mod.label}`}>
      <input id="q" name="q" type="search" className="input" aria-label="Search" defaultValue={p.q} placeholder="Search all fields" />
      {filterable.map(f => <select key={f.key} name={`f_${f.key}`} className="input" aria-label={f.label} defaultValue={p.filters[f.key] ?? ''}><option value="">Any {f.label.toLowerCase()}</option>{f.kind === 'choice' ? (f.options ?? []).map(o => <option key={o}>{o}</option>) : <><option value="yes">Yes</option><option value="no">No</option></>}</select>)}
      <button className="btn">Apply</button>{filtered && <Link className="btn quiet" href={`/work/${module}`}>Clear</Link>}
    </form>
    <DataTable caption={mod.label} rows={rows} empty={filtered ? 'No records match these filters.' : 'No records yet.'}
      columns={[...cols.map((f, i) => ({ header: f.label, cell: (r: (typeof rows)[number]) => { const t = formatValue(f, r.data[f.key]) || '-'; return i === 0 ? <Link href={`/work/${module}/${r.id}`}>{t}</Link> : t; } })),
        ...(cols.length === 0 ? [{ header: 'Record', cell: (r: (typeof rows)[number]) => <Link href={`/work/${module}/${r.id}`}>Open</Link> }] : []),
        { header: 'Added', cell: r => new Date(r.createdAt).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) }]} />
    {pageCount > 1 && <nav className="pager" aria-label="Pagination">
      {page > 1 ? <Link className="btn" href={href(page - 1)}>Previous</Link> : <span />}<span className="muted">Page {page} of {pageCount}</span>
      {page < pageCount ? <Link className="btn" href={href(page + 1)}>Next</Link> : <span />}</nav>}
  </div>;
}
