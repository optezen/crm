import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { runQuery } from '../../../lib/analytics/service';
import { REPORTS, REPORT_GROUPS } from '../../../lib/analytics/reports';
import { RANGES, type Query, type Range } from '../../../lib/analytics/types';
import { Card } from '../../../components/ui/Card';
import { Chart, DataTable2 } from '../../../components/charts';
import { PageHeader } from '../../../components/ui/PageHeader';

export default async function Reports({ searchParams }: { searchParams: Promise<{ r?: string; range?: string }> }) {
  const sp = await searchParams; const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const report = REPORTS.find(x => x.key === sp.r) ?? REPORTS[0]!; const range = RANGES.find(x => x.value === sp.range)?.value as Range | undefined;
  const tz = s.config.operations?.appointments?.timezone ?? 'UTC';
  let body = null;
  {
    const q: Query = { ...structuredClone(report.query), tz, ...(report.query.date && range ? { date: { ...report.query.date, range } } : {}) };
    const res = await runQuery(await supabaseServer(), s.organizationId, q);
    body = <Card title={report.title} description={report.definition} action={res.ok && <a className="btn" href={`/api/reports/export?r=${report.key}${range ? `&range=${range}` : ''}`}>Export CSV</a>}>
      {res.ok ? <div className="stack">{report.query.date && <form className="toolbar" action="/reports"><input type="hidden" name="r" value={report.key} /><label htmlFor="rg">Period</label><select id="rg" name="range" className="input" defaultValue={range ?? report.query.date.range}>{RANGES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select><button className="btn">Apply</button></form>}<Chart type={report.chart} result={res.result} funnelOrder={report.key === 'lead_funnel' ? s.config.pipeline.stages : undefined} />{report.chart !== 'table' && report.chart !== 'kpi' && <DataTable2 result={res.result} />}
        <p className="muted small">{res.result.definition.replaceAll(' · ', ', ')}. Time zone: {tz}.</p></div>
        : <p className={res.code === 'forbidden' ? 'muted' : 'err'} role="alert">{res.code === 'forbidden' ? `Your role does not have access to this report. ${res.error}` : res.error}</p>}</Card>;
  }
  return <div className="stack">
    <PageHeader title="Reports" />
    <div className="reports">
      <nav aria-label="Reports" className="sublist">{REPORT_GROUPS.map(g => <div key={g}><h2>{g}</h2>{REPORTS.filter(x => x.group === g).map(x => <Link key={x.key} href={`/reports?r=${x.key}`} aria-current={x.key === report.key ? 'page' : undefined}>{x.title}</Link>)}</div>)}</nav>
      {body}</div></div>;
}
