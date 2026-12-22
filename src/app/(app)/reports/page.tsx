import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { loadCatalog, runQuery } from '../../../lib/analytics/service';
import { REPORTS, REPORT_GROUPS } from '../../../lib/analytics/reports';
import { RANGES, type Op, type Query, type Range, type WidgetType } from '../../../lib/analytics/types';
import { NewReport } from '../../../components/crm/NewReport';
import { AutoForm } from '../../../components/ui/AutoForm';
import { Icon } from '../../../components/ui/Icon';
import { Menu } from '../../../components/ui/Menu';
import { Chart, DataTable2 } from '../../../components/charts';
import { PageHeader } from '../../../components/ui/PageHeader';
import { deleteReportAction, toggleReportFavoriteAction } from './actions';

type SavedReportRow = {
  id: string;
  folder: string;
  name: string;
  description: string | null;
  chart_type: WidgetType;
  query: Query;
  is_favorite: boolean;
  is_shared: boolean;
  created_by: string;
};

const CHART_TYPES: [WidgetType, string][] = [
  ['bar', 'Bars'],
  ['line', 'Line'],
  ['pie', 'Pie'],
  ['funnel', 'Funnel'],
  ['kpi', 'One number'],
  ['table', 'Table'],
];

const FILTER_OPS: [Op, string][] = [
  ['eq', 'is'],
  ['neq', 'is not'],
  ['gt', 'more than'],
  ['gte', 'at least'],
  ['lt', 'less than'],
  ['lte', 'at most'],
];

export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<{
    r?: string;
    custom?: string;
    range?: string;
    q?: string;
    folder?: string;
    chart?: string;
    ff?: string;
    fo?: string;
    fv?: string;
    details?: string;
  }>;
}) {
  const sp = await searchParams;
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;

  const db = await supabaseServer();
  const tz = s.config.operations?.appointments?.timezone ?? 'UTC';
  const manager = ['owner', 'admin', 'manager'].includes(s.role);

  const [savedRes, catalog] = await Promise.all([
    db.from('saved_reports')
      .select('id, folder, name, description, chart_type, query, is_favorite, is_shared, created_by')
      .eq('organization_id', s.organizationId)
      .order('is_favorite', { ascending: false })
      .order('created_at', { ascending: false }),
    loadCatalog(db, s.organizationId),
  ]);

  const savedReports = (savedRes.data ?? []) as SavedReportRow[];
  const search = (sp.q ?? '').trim().toLowerCase();
  const activeFolder = (sp.folder ?? '').trim();

  const customFolders = [...new Set(savedReports.map(x => x.folder))].filter(f => !(REPORT_GROUPS as readonly string[]).includes(f));

  const activeCustom = sp.custom ? savedReports.find(x => x.id === sp.custom) ?? null : null;
  const activeBuiltIn = !activeCustom ? REPORTS.find(x => x.key === sp.r) ?? null : null;

  // ----- the list of reports, by folder -----
  if (!activeCustom && !activeBuiltIn) {
    type Row = { key: string; href: string; name: string; text: string | null; folder: string; chart: WidgetType; fav: boolean | null; id: string | null };
    const all: Row[] = [
      ...savedReports.map(x => ({ key: x.id, href: `/reports?custom=${x.id}`, name: x.name, text: x.description, folder: x.folder, chart: x.chart_type, fav: x.is_favorite, id: x.id })),
      ...REPORTS.map(x => ({ key: x.key, href: `/reports?r=${x.key}`, name: x.title, text: x.definition, folder: x.group, chart: x.chart as WidgetType, fav: null, id: null })),
    ];
    const inFolder = (f: string) => all.filter(x => !f || (f === 'favorites' ? x.fav : x.folder === f));
    const rows = inFolder(activeFolder).filter(x => !search || x.name.toLowerCase().includes(search) || x.folder.toLowerCase().includes(search));
    const folderHref = (f: string) => `/reports${f ? `?folder=${encodeURIComponent(f)}` : ''}`;
    const folderLink = (f: string, label: string) => <Link key={f} href={folderHref(f)} aria-current={activeFolder === f ? 'page' : undefined}><span>{label}</span><small>{inFolder(f).length}</small></Link>;
    return <div className="stack">
      <PageHeader title="Reports" badge={<span className="muted">{all.length} reports</span>} actions={catalog && <NewReport sources={catalog.sources} charts={CHART_TYPES} folders={customFolders} canShare={manager} />} />
      <div className="lib">
        <nav className="card lib-folders" aria-label="Report folders">
          {folderLink('', 'All reports')}{folderLink('favorites', 'Favourites')}
          {customFolders.length > 0 && <><h2>Made by you</h2>{customFolders.map(f => folderLink(f, f))}</>}
          <h2>Ready made</h2>{REPORT_GROUPS.map(g => folderLink(g, g))}
        </nav>
        <div className="lt-card">
          <form className="lt-bar" action="/reports" role="search">{activeFolder && <input type="hidden" name="folder" value={activeFolder} />}
            <strong>{activeFolder === 'favorites' ? 'Favourites' : activeFolder || 'All reports'}</strong><span className="push" />
            <span className="lt-search"><Icon name="search" size={15} /><input className="input" type="search" name="q" defaultValue={sp.q ?? ''} placeholder="Search reports" aria-label="Search reports" /></span></form>
          {rows.length === 0 ? <div className="empty-state"><strong>No reports here</strong><p>{activeFolder === 'favorites' ? 'Open one of your own reports and press the star to keep it here.' : 'Try another word or folder.'}</p></div>
            : <div className="table-wrap" role="region" aria-label="Reports" tabIndex={0}><table className="lt-table lib-table"><thead><tr><th scope="col">Report</th><th scope="col">Folder</th><th scope="col">Shown as</th></tr></thead>
              <tbody>{rows.map(x => <tr key={x.key}><td><span className="lib-name"><Icon name={x.chart === 'table' ? 'table' : 'chart'} size={17} /><span><Link href={x.href} className="lt-name">{x.name}</Link>{x.text && <small className="muted" title={x.text}>{x.text}</small>}</span>{x.fav && <Icon name="star" size={15} className="starred" />}</span></td>
                <td>{x.folder}</td><td>{CHART_TYPES.find(([k]) => k === x.chart)?.[1]}</td></tr>)}</tbody></table></div>}
        </div>
      </div>
    </div>;
  }

  // ----- one report, on its own page -----
  const baseQuery: Query = activeCustom ? structuredClone(activeCustom.query) : structuredClone(activeBuiltIn!.query);
  const range = RANGES.find(x => x.value === sp.range)?.value as Range | undefined;
  const chartOverride = CHART_TYPES.find(([k]) => k === sp.chart)?.[0];
  const chartType: WidgetType = chartOverride ?? (activeCustom ? activeCustom.chart_type : activeBuiltIn!.chart);
  const showDetails = sp.details !== '0';

  const filterField = (sp.ff ?? '').trim();
  const filterOp = FILTER_OPS.find(([k]) => k === sp.fo)?.[0];
  const filterVal = (sp.fv ?? '').trim();

  const runtimeQuery: Query = {
    ...baseQuery,
    tz,
    ...(baseQuery.date && range ? { date: { ...baseQuery.date, range } } : {}),
    ...(filterField && filterOp && filterVal
      ? { filters: [...(baseQuery.filters ?? []), { field: filterField, op: filterOp, value: filterVal }] }
      : {}),
  };

  const res = await runQuery(db, s.organizationId, runtimeQuery);
  const sourceMeta = catalog?.sources.find(src => src.source === runtimeQuery.source);
  const reportTitle = activeCustom ? activeCustom.name : activeBuiltIn!.title;
  const reportDesc = activeCustom ? (activeCustom.description ?? undefined) : activeBuiltIn!.definition;

  const canDeleteCustom = activeCustom && (activeCustom.created_by === s.userId || manager);

  const both = res.ok && showDetails && chartType !== 'table' && chartType !== 'kpi';
  const filterable = sourceMeta?.fields.filter(f => f.filterable) ?? [], filterOn = Boolean(filterField && filterOp && filterVal);
  const folder = activeCustom ? activeCustom.folder : activeBuiltIn!.group;

  return <div className="stack">
    <PageHeader title={reportTitle} back={{ href: `/reports?folder=${encodeURIComponent(folder)}`, label: folder }} description={reportDesc} actions={<>
      {activeCustom && <form action={toggleReportFavoriteAction.bind(null, activeCustom.id)}><button className="btn" type="submit" aria-pressed={activeCustom.is_favorite}><Icon name="star" size={16} className={activeCustom.is_favorite ? 'starred' : undefined} />{activeCustom.is_favorite ? 'Favourite' : 'Add to favourites'}</button></form>}
      {canDeleteCustom && <Menu label="More" buttonClass="btn icon-only" summary={<Icon name="more" />}><form action={deleteReportAction.bind(null, activeCustom.id)}><button type="submit" className="danger">Delete this report</button></form></Menu>}
      {res.ok && activeBuiltIn && <a className="btn primary" href={`/api/reports/export?r=${activeBuiltIn.key}${range ? `&range=${range}` : ''}`}>Export</a>}
    </>} />
    <div className="lt-card rp">
      <AutoForm className="lt-bar" action="/reports" label="Change this report">
        {activeCustom ? <input type="hidden" name="custom" value={activeCustom.id} /> : <input type="hidden" name="r" value={activeBuiltIn!.key} />}
        {baseQuery.date && <label className="rp-pick"><span>Period</span><select name="range" data-auto className="input" defaultValue={range ?? baseQuery.date.range}>{RANGES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label>}
        <label className="rp-pick"><span>Shown as</span><select name="chart" data-auto className="input" defaultValue={chartType}>{CHART_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {filterable.length > 0 && <Menu panel align="left" buttonClass={`btn${filterOn ? ' on' : ''}`} summary={<><Icon name="filter" size={15} />Filter{filterOn && <span className="count">1</span>}</>}>
          <div className="stack rp-filter">
            <div className="field"><label htmlFor="rf-f">Only show rows where</label><select id="rf-f" name="ff" className="input" defaultValue={filterField}><option value="">Choose a field</option>{filterable.map(f => <option key={f.field} value={f.field}>{f.label}</option>)}</select></div>
            <select name="fo" className="input" aria-label="How to compare" defaultValue={filterOp ?? 'eq'}>{FILTER_OPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="fv" className="input" aria-label="Value" defaultValue={filterVal} placeholder="Value" />
            <button className="btn primary sm" type="submit">Use filter</button></div></Menu>}
        {filterOn && <Link className="small" href={`/reports?${new URLSearchParams({ ...(activeCustom ? { custom: activeCustom.id } : { r: activeBuiltIn!.key }), ...(range ? { range } : {}), ...(chartOverride ? { chart: chartOverride } : {}) })}`}>Remove filter</Link>}
        {res.ok && <span className="push muted small">{res.result.row_count} {res.result.row_count === 1 ? 'row' : 'rows'}</span>}
      </AutoForm>
      {res.ok ? <div className={`rp-body${both ? ' two' : ''}`}>
        <div className="rp-chart"><Chart type={chartType} result={res.result} funnelOrder={activeBuiltIn?.key === 'lead_funnel' ? s.config.pipeline.stages : undefined} /></div>
        {both && <DataTable2 result={res.result} />}
      </div> : <p className={`rp-msg ${res.code === 'forbidden' ? 'muted' : 'err'}`} role="alert">{res.code === 'forbidden' ? `Your role does not have access to this report. ${res.error}` : res.error}</p>}
      {res.ok && <div className="lt-foot"><span>{res.result.definition.replaceAll(' · ', ', ')}. Times in {tz}.</span></div>}
    </div>
  </div>;
}
