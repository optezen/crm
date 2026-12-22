import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { loadCatalog, runQuery } from '../../../lib/analytics/service';
import { REPORTS, REPORT_GROUPS } from '../../../lib/analytics/reports';
import { RANGES, type Op, type Query, type Range, type WidgetType } from '../../../lib/analytics/types';
import { ActionForm } from '../../../components/ui/ActionForm';
import { Card } from '../../../components/ui/Card';
import { Chart, DataTable2 } from '../../../components/charts';
import { PageHeader } from '../../../components/ui/PageHeader';
import { deleteReportAction, saveReportAction, toggleReportFavoriteAction } from './actions';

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
  ['bar', 'Bar Chart'],
  ['line', 'Line Chart'],
  ['pie', 'Pie Chart'],
  ['funnel', 'Funnel'],
  ['kpi', 'KPI'],
  ['table', 'Tabular / Summary'],
];

const FILTER_OPS: [Op, string][] = [
  ['eq', 'equals'],
  ['neq', 'not equal'],
  ['gt', 'greater than'],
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

  const customFolders = [...new Set(savedReports.map(x => x.folder))];
  const allFolders = [...REPORT_GROUPS, ...customFolders.filter(f => !(REPORT_GROUPS as readonly string[]).includes(f))];

  const activeCustom = sp.custom ? savedReports.find(x => x.id === sp.custom) ?? null : null;
  const activeBuiltIn = !activeCustom ? (REPORTS.find(x => x.key === sp.r) ?? REPORTS[0]!) : null;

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
  const reportDesc = activeCustom ? (activeCustom.description ?? `${activeCustom.folder} · Custom report`) : activeBuiltIn!.definition;

  const filteredBuiltIns = REPORTS.filter(x =>
    (!search || x.title.toLowerCase().includes(search) || x.group.toLowerCase().includes(search)) &&
    (!activeFolder || activeFolder === 'favorites' ? activeFolder !== 'favorites' : x.group === activeFolder)
  );
  const filteredCustom = savedReports.filter(x =>
    (!search || x.name.toLowerCase().includes(search) || x.folder.toLowerCase().includes(search)) &&
    (!activeFolder || (activeFolder === 'favorites' ? x.is_favorite : x.folder === activeFolder))
  );

  const canDeleteCustom = activeCustom && (activeCustom.created_by === s.userId || manager);

  return (
    <div className="stack">
      <PageHeader
        title="Reports"
        badge={<span className="muted">{REPORTS.length + savedReports.length} reports</span>}
        actions={
          <form method="get" action="/reports" className="row" style={{ gap: 6 }}>
            <input className="input sm" name="q" defaultValue={sp.q ?? ''} placeholder="Search all reports..." />
            <select className="input sm" name="folder" defaultValue={activeFolder}>
              <option value="">All Folders</option>
              <option value="favorites">★ Favorites ({savedReports.filter(x => x.is_favorite).length})</option>
              {allFolders.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <button className="btn sm" type="submit">Go</button>
          </form>
        }
      />

      <details className="card">
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>+ Create Custom Report</summary>
        <div style={{ marginTop: 12 }}>
          <ActionForm action={saveReportAction} submit="Save & Run Report">
            <div className="grid2">
              <label className="field"><span>Report name *</span><input className="input" name="name" required maxLength={100} placeholder="e.g. Leads by Stage This Month" /></label>
              <label className="field"><span>Folder</span><input className="input" name="folder" defaultValue="Custom Reports" maxLength={60} /></label>
              <label className="field">
                <span>Data source</span>
                <select className="input" name="source" defaultValue="leads">
                  {(catalog?.sources ?? [{ source: 'leads', label: 'Leads' }, { source: 'tasks', label: 'Tasks' }]).map(src => (
                    <option key={src.source} value={src.source}>{src.label}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Chart / Layout</span>
                <select className="input" name="chartType" defaultValue="bar">
                  {CHART_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Group by field</span>
                <input className="input" name="groupBy" defaultValue="stage" placeholder="e.g. stage, source, status, owner_id" />
              </label>
              <label className="field">
                <span>Metric</span>
                <select className="input" name="metricOp" defaultValue="count">
                  <option value="count">Record Count</option>
                  <option value="sum">Sum</option>
                  <option value="avg">Average</option>
                </select>
              </label>
              <label className="field">
                <span>Period</span>
                <select className="input" name="range" defaultValue="this_month">
                  {RANGES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}
                </select>
              </label>
              <label className="field"><span>Description</span><input className="input" name="description" maxLength={500} placeholder="Optional summary" /></label>
            </div>
            {manager && (
              <label className="chk small">
                <input type="checkbox" name="isShared" defaultChecked />
                Share report with everyone in workspace
              </label>
            )}
          </ActionForm>
        </div>
      </details>

      <div className="reports">
        <nav aria-label="Reports" className="sublist">
          {filteredCustom.length > 0 && (
            <div>
              <h2>Custom Reports ({filteredCustom.length})</h2>
              {filteredCustom.map(c => (
                <Link key={c.id} href={`/reports?custom=${c.id}`} aria-current={activeCustom?.id === c.id ? 'page' : undefined}>
                  {c.is_favorite ? '★ ' : ''}{c.name}
                </Link>
              ))}
            </div>
          )}
          {REPORT_GROUPS.map(g => {
            const items = filteredBuiltIns.filter(x => x.group === g);
            if (!items.length) return null;
            return (
              <div key={g}>
                <h2>{g}</h2>
                {items.map(x => (
                  <Link key={x.key} href={`/reports?r=${x.key}`} aria-current={activeBuiltIn?.key === x.key ? 'page' : undefined}>
                    {x.title}
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>

        <Card
          title={reportTitle}
          description={reportDesc}
          action={
            <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {activeCustom && (
                <form action={toggleReportFavoriteAction.bind(null, activeCustom.id)}>
                  <button className="btn sm" type="submit" title="Toggle favorite">{activeCustom.is_favorite ? '★ Favorited' : '☆ Favorite'}</button>
                </form>
              )}
              {canDeleteCustom && (
                <form action={deleteReportAction.bind(null, activeCustom.id)}>
                  <button className="btn sm" type="submit" style={{ color: 'var(--red)' }}>Delete</button>
                </form>
              )}
              {res.ok && activeBuiltIn && (
                <a className="btn primary sm" href={`/api/reports/export?r=${activeBuiltIn.key}${range ? `&range=${range}` : ''}`}>Export CSV</a>
              )}
            </span>
          }
        >
          <div className="stack">
            <form className="toolbar" action="/reports" style={{ flexWrap: 'wrap', gap: 8 }}>
              {activeCustom ? <input type="hidden" name="custom" value={activeCustom.id} /> : <input type="hidden" name="r" value={activeBuiltIn!.key} />}
              {baseQuery.date && (
                <label className="row small" style={{ gap: 4, alignItems: 'center' }}>
                  <span>Period</span>
                  <select name="range" className="input sm" defaultValue={range ?? baseQuery.date.range}>
                    {RANGES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}
                  </select>
                </label>
              )}
              <label className="row small" style={{ gap: 4, alignItems: 'center' }}>
                <span>Chart</span>
                <select name="chart" className="input sm" defaultValue={chartType}>
                  {CHART_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              {sourceMeta && sourceMeta.fields.length > 0 && (
                <>
                  <select name="ff" className="input sm" aria-label="Filter field" defaultValue={filterField}>
                    <option value="">Filter field…</option>
                    {sourceMeta.fields.filter(f => f.filterable).map(f => <option key={f.field} value={f.field}>{f.label}</option>)}
                  </select>
                  <select name="fo" className="input sm" aria-label="Filter operator" defaultValue={filterOp ?? 'eq'}>
                    {FILTER_OPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <input name="fv" className="input sm" aria-label="Filter value" defaultValue={filterVal} placeholder="Value" style={{ width: 120 }} />
                </>
              )}
              <button className="btn sm" type="submit">Apply</button>
              <Link
                className="btn quiet sm"
                href={`/reports?${new URLSearchParams({
                  ...(activeCustom ? { custom: activeCustom.id } : { r: activeBuiltIn!.key }),
                  ...(range ? { range } : {}),
                  ...(chartOverride ? { chart: chartOverride } : {}),
                  details: showDetails ? '0' : '1',
                }).toString()}`}
              >
                {showDetails ? 'Hide Details' : 'Show Details'}
              </Link>
            </form>

            {res.ok ? (
              <>
                <div className="row small muted" style={{ justifyContent: 'space-between' }}>
                  <span>Total Rows: <strong>{res.result.row_count}</strong></span>
                  <span>Time zone: {tz}</span>
                </div>
                <Chart
                  type={chartType}
                  result={res.result}
                  funnelOrder={activeBuiltIn?.key === 'lead_funnel' ? s.config.pipeline.stages : undefined}
                />
                {showDetails && chartType !== 'table' && chartType !== 'kpi' && <DataTable2 result={res.result} />}
                <p className="muted small">{res.result.definition.replaceAll(' · ', ', ')}.</p>
              </>
            ) : (
              <p className={res.code === 'forbidden' ? 'muted' : 'err'} role="alert">
                {res.code === 'forbidden' ? `Your role does not have access to this report. ${res.error}` : res.error}
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
