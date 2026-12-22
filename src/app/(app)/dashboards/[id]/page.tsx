import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { listDashboards, loadCatalog, loadDashboard, runQuery } from '../../../../lib/analytics/service';
import { RANGES, type Range, type Widget } from '../../../../lib/analytics/types';
import { Chart } from '../../../../components/charts';
import { DashboardEditor } from '../../../../components/DashboardEditor';
import { AutoForm } from '../../../../components/ui/AutoForm';
import { Icon } from '../../../../components/ui/Icon';
import { Menu } from '../../../../components/ui/Menu';
import { Card } from '../../../../components/ui/Card';
import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; proposal?: string; plan?: string; step?: string; range?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;

  const db = await supabaseServer();
  const canShare = ['owner', 'admin', 'manager'].includes(s.role);
  const catalog = await loadCatalog(db, s.organizationId);
  if (!catalog) return <Notice title="Dashboards unavailable">The data catalog could not be loaded. Please try again.</Notice>;

  if (id === 'new') {
    let initial = { name: '', description: '', visibility: 'personal' as 'personal' | 'organization', version: null as number | null, widgets: [] as Widget[] };
    let proposalId: string | null = null;
    let banner: string | null = null;
    if (sp.proposal && /^[0-9a-f-]{36}$/i.test(sp.proposal)) {
      const pr = await db.rpc('ai_get_proposal', { p_org: s.organizationId, p_proposal: sp.proposal });
      const p = pr.data as { kind: string; status: string; title: string; payload: { name?: string; description?: string | null; visibility?: string; widgets?: Widget[] } } | null;
      if (pr.error || !p || p.kind !== 'dashboard') banner = 'The AI proposal was not found, so this is a blank dashboard.';
      else if (p.status !== 'pending') banner = 'That AI proposal was already handled. Find the dashboard in your list.';
      else {
        proposalId = sp.proposal;
        initial = { name: String(p.payload.name ?? p.title), description: p.payload.description ?? '', visibility: p.payload.visibility === 'organization' && canShare ? 'organization' : 'personal', version: null, widgets: Array.isArray(p.payload.widgets) ? p.payload.widgets : [] };
        banner = 'Drafted by the assistant and not saved yet. Edit the widgets, then save.';
      }
    }
    let planRef: { plan: string; step: string } | null = null;
    if (sp.plan && sp.step && /^[0-9a-f-]{36}$/i.test(sp.plan) && /^[a-z][a-z0-9_]{0,29}$/.test(sp.step)) {
      const pr = await db.rpc('ai_plan_get', { p_org: s.organizationId, p_plan: sp.plan });
      const pl = pr.data as { plan: { status: string }; steps: { key: string; kind: string; decision: string; state: string; args: { name?: string; description?: string | null; visibility?: string; widgets?: Widget[] } }[] } | null;
      const st = pl?.steps.find(x => x.key === sp.step);
      if (pr.error || !pl || !st || st.kind !== 'dashboard') banner = 'The plan step was not found, so this is a blank dashboard.';
      else if (st.state === 'applied') banner = 'That dashboard step was already applied.';
      else {
        planRef = { plan: sp.plan, step: sp.step };
        initial = { name: String(st.args.name ?? ''), description: st.args.description ?? '', visibility: st.args.visibility === 'organization' && canShare ? 'organization' : 'personal', version: null, widgets: Array.isArray(st.args.widgets) ? st.args.widgets : [] };
        banner = 'From a multi-step plan. Its modules must be published first (the widgets read them). Edit freely, then save: the plan will treat this step as done.';
      }
    }
    return <div className="stack"><PageHeader title="New dashboard" back={{ href: '/dashboards', label: 'Dashboards' }} /><DashboardEditor id={null} initial={initial} catalog={catalog} canShare={canShare} proposalId={proposalId} banner={banner} stages={s.config.pipeline.stages} planRef={planRef} /></div>;
  }

  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [d, allDashboards] = await Promise.all([
    loadDashboard(db, s.organizationId, id),
    listDashboards(db, s.organizationId),
  ]);
  if (!d) notFound();

  const canEdit = d.owner_id === s.userId || s.role === 'owner' || s.role === 'admin';
  if (sp.edit === '1' && canEdit) {
    return <div className="stack"><PageHeader title={d.name} back={{ href: `/dashboards/${id}`, label: 'Back to dashboard' }} /><DashboardEditor id={id} initial={{ name: d.name, description: d.description ?? '', visibility: d.visibility, version: d.version, widgets: d.widgets }} catalog={catalog} canShare={canShare} stages={s.config.pipeline.stages} /></div>;
  }

  const globalRange = RANGES.find(x => x.value === sp.range)?.value as Range | undefined;
  const tz = s.config.operations?.appointments?.timezone ?? 'UTC';
  const results = await Promise.all(
    d.widgets.map(w => {
      const q = globalRange && w.query.date
        ? { ...w.query, tz, date: { ...w.query.date, range: globalRange } }
        : { ...w.query, tz };
      return runQuery(db, s.organizationId, q);
    })
  );

  const items = d.widgets.map((w, i) => ({ w, r: results[i]!, key: w.id ?? String(i) }));
  const numbers = items.filter(x => x.w.type === 'kpi'), charts = items.filter(x => x.w.type !== 'kpi').map(x => ({ ...x, span: Math.min(12, x.w.w) }));
  // the numbers sit in their own row, so the last chart in each row grows to fill the space they left
  for (let i = 0, used = 0; i < charts.length; i++) { used += charts[i]!.span; const next = charts[i + 1]; if (!next || used + next.span > 12) { charts[i]!.span += 12 - used; used = 0; } }
  const problem = (r: Extract<(typeof results)[number], { ok: false }>) => <p className={r.code === 'forbidden' ? 'muted' : 'err'} role={r.code === 'forbidden' ? 'status' : 'alert'}>{r.code === 'forbidden' ? `You do not have access to this data. ${r.error}` : r.error}</p>;
  const save = (w: Widget) => w.id && <a className="ic" href={`/api/reports/export?widget=${w.id}`} title="Export" aria-label={`Export ${w.title}`}><Icon name="download" size={16} /></a>;

  return (
    <div className="stack">
      <PageHeader title={d.name} back={{ href: '/dashboards', label: 'Dashboards' }} description={d.description || undefined} actions={<>
        {allDashboards.length > 1 && <Menu label="Open another dashboard" summary={<>Switch<Icon name="down" size={15} /></>}>{allDashboards.map(x => <Link key={x.id} href={`/dashboards/${x.id}`} aria-current={x.id === id ? 'page' : undefined}>{x.name}</Link>)}</Menu>}
        <AutoForm action={`/dashboards/${id}`} label="Period"><select name="range" data-auto className="input" aria-label="Period for every chart" defaultValue={globalRange ?? ''}><option value="">Usual periods</option>{RANGES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></AutoForm>
        {canEdit && <Link className="btn primary" href={`/dashboards/${id}?edit=1`}>Edit</Link>}
      </>} />

      {d.widgets.length === 0 && <Notice title="This dashboard is empty">{canEdit ? 'Press Edit to add your first number or chart.' : 'Its owner has not added anything yet.'}</Notice>}

      {numbers.length > 0 && <div className="kpis">{numbers.map(({ w, r, key }) => {
        const target = typeof w.options?.target === 'number' && w.options.target > 0 ? w.options.target : null, raw = r.ok ? r.result.rows[0]?.value : null, value = raw === null || raw === undefined ? null : Number(raw);
        const pct = target !== null && value !== null ? Math.max(0, Math.round((value / target) * 100)) : null;
        return <section key={key} className="kpi-tile" aria-label={w.title}><h2>{w.title}</h2>{r.ok ? <><strong>{value === null ? 'No data' : value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
          {pct !== null && <><div className={`meter${pct >= 100 ? ' full' : ''}`} role="img" aria-label={`${pct}% of the target`}><i style={{ width: `${Math.min(100, pct)}%` }} /></div><small>{pct}% of {target!.toLocaleString('en-IN')}</small></>}</> : problem(r)}{save(w)}</section>; })}</div>}

      {charts.length > 0 && <div className="dash">{charts.map(({ w, r, key, span }) => <div key={key} style={{ gridColumn: `span ${span}` }}>
        <Card title={w.title} action={r.ok ? save(w) : undefined}>{r.ok ? <>
          <Chart type={w.type} result={r.result} funnelOrder={w.type === 'funnel' && w.query.source === 'leads' && w.query.group_by?.[0]?.field === 'stage' ? s.config.pipeline.stages : undefined} />
          {r.result.truncated && <p className="muted small">Showing the first {r.result.row_count} rows.</p>}</> : problem(r)}</Card></div>)}</div>}
    </div>
  );
}
