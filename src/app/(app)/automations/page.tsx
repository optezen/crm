import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { canBuild } from '../../../lib/workspace/resolve';
import { supabaseServer } from '../../../lib/supabase/server';
import { listRuns, listWorkflows } from '../../../lib/automation/service';
import { Card } from '../../../components/ui/Card';
import { Notice } from '../../../components/ui/Notice';
import { RunLog } from './RunLog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Icon, Tile } from '../../../components/ui/Icon';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' });

export default async function Automations({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  if (!canBuild(s.role)) {
    return <Notice title="Automations are limited to owners and admins">Ask an owner or admin to set up or review automations.</Notice>;
  }

  const sp = await searchParams;
  const search = (sp.q ?? '').trim().toLowerCase();
  const statusFilter = (sp.status ?? '').trim();

  const db = await supabaseServer();
  const [wf, runs, wips] = await Promise.all([
    listWorkflows(db, s.organizationId),
    listRuns(db, s.organizationId, undefined, 25),
    db.from('automation_wip').select('id, name, workflow_id, updated_at').eq('organization_id', s.organizationId).order('updated_at', { ascending: false }).limit(20),
  ]);

  const allRules = wf.ok ? wf.value : [];
  const activeCount = allRules.filter(w => w.enabled).length;
  const recentRuns = runs.ok ? runs.value : [];
  const failedRuns = recentRuns.filter(r => r.status === 'failed' || r.status === 'dead_letter').length;

  const filtered = allRules.filter(w => {
    if (search && !w.name.toLowerCase().includes(search)) return false;
    if (statusFilter === 'active' && !w.enabled) return false;
    if (statusFilter === 'paused' && (w.enabled || !w.publishedVersion)) return false;
    if (statusFilter === 'draft' && w.publishedVersion) return false;
    return true;
  });

  return (
    <div className="stack">
      <PageHeader
        title="Workflow Rules"
        description="Event-driven and scheduled automations that run across your CRM."
        actions={
          <span className="row" style={{ gap: 8 }}>
            <Link className="btn" href="/builder/schedules">Scheduled Workflows</Link>
            <Link className="btn primary" href="/automations/new">Create Rule</Link>
          </span>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <div className="card"><span className="small muted">Total Rules</span><div style={{ fontSize: 22, fontWeight: 700 }}>{allRules.length}</div></div>
        <div className="card"><span className="small muted">Active</span><div style={{ fontSize: 22, fontWeight: 700, color: 'var(--good)' }}>{activeCount}</div></div>
        <div className="card"><span className="small muted">Recent Runs</span><div style={{ fontSize: 22, fontWeight: 700 }}>{recentRuns.length}</div></div>
        <div className="card"><span className="small muted">Failed Runs</span><div style={{ fontSize: 22, fontWeight: 700, color: failedRuns > 0 ? 'var(--red)' : 'inherit' }}>{failedRuns}</div></div>
      </div>

      <form method="get" action="/automations" className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="input sm" name="q" defaultValue={sp.q ?? ''} placeholder="Search workflow rules..." style={{ minWidth: 220 }} />
        <select className="input sm" name="status" defaultValue={statusFilter}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="draft">Draft</option>
        </select>
        <button className="btn sm" type="submit">Filter</button>
        {(search || statusFilter) && <Link className="btn quiet sm" href="/automations">Reset</Link>}
      </form>

      {!wf.ok && <Notice title="Automations could not be loaded">{wf.error}</Notice>}

      {wf.ok && allRules.length === 0 && (
        <div className="card empty-state">
          <strong>No workflow rules yet</strong>
          <p>Start with a classic rule: when a new lead comes in, assign it round-robin and schedule a follow-up task.</p>
          <Link className="btn primary" href="/automations/new">Create your first rule</Link>
        </div>
      )}

      {wf.ok && allRules.length > 0 && (
        <div className="table-wrap" role="region" aria-label="Workflow Rules" tabIndex={0}>
          <table className="lt-table">
            <thead>
              <tr>
                <th scope="col">Rule Name</th>
                <th scope="col">Status</th>
                <th scope="col">Version</th>
                <th scope="col">Modified On</th>
                <th scope="col"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={5} className="muted">No rules match your filter.</td></tr>
              ) : filtered.map(w => (
                <tr key={w.id}>
                  <td>
                    <Link href={`/automations/${w.id}`} className="lt-name">{w.name}</Link>
                  </td>
                  <td>
                    <span className={`badge ${w.enabled ? 'ok' : ''}`}>
                      {w.enabled ? 'Active' : w.publishedVersion ? 'Paused' : 'Draft'}
                    </span>
                  </td>
                  <td className="muted num">{w.publishedVersion ? `v${w.publishedVersion}` : 'Unpublished'}</td>
                  <td className="muted">{fmt(w.updatedAt)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <Link className="btn quiet sm" href={`/automations/${w.id}`}>Edit rule</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(wips.data ?? []).length > 0 && (
        <section className="stack" style={{ gap: 8 }}>
          <h2>Unfinished drafts</h2>
          <div className="setlist">
            {(wips.data ?? []).map(x => (
              <Link key={x.id} href={`/automations/${x.workflow_id ?? 'new'}?wip=${x.id}`}>
                <Tile icon="pencil" tone="plain" />
                <span><strong>{x.name}</strong><small className="muted">Only you can see this</small></span>
                <Icon name="next" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <Card title="Execution Usage & Run Log">
        {runs.ok ? <RunLog runs={runs.value} showWorkflow /> : <p className="err">{runs.error}</p>}
      </Card>
      <p className="muted small">Automations run on the background worker. <Link href="/builder/operations">Check worker health</Link></p>
    </div>
  );
}
