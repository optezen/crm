import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { canBuild } from '../../../lib/workspace/resolve';
import { supabaseServer } from '../../../lib/supabase/server';
import { listRuns, listWorkflows } from '../../../lib/automation/service';
import { Card } from '../../../components/ui/Card';
import { Notice } from '../../../components/ui/Notice';
import { RunLog } from './RunLog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Icon } from '../../../components/ui/Icon';

export default async function Automations() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (!canBuild(s.role)) return <Notice title="Automations are limited to owners and admins">Ask an owner or admin to set up or review automations.</Notice>;
  const db = await supabaseServer();
  const [wf, runs, wips] = await Promise.all([listWorkflows(db, s.organizationId), listRuns(db, s.organizationId, undefined, 20), db.from('automation_wip').select('id, name, workflow_id, updated_at').eq('organization_id', s.organizationId).order('updated_at', { ascending: false }).limit(20)]);
  return <div className="stack">
    <PageHeader title="Automations" description="Run steps when a record is created or changes." actions={<Link className="btn primary" href="/automations/new">New automation</Link>} />
    {!wf.ok && <Notice title="Automations could not be loaded">{wf.error}</Notice>}
    {wf.ok && wf.value.length === 0 && <div className="card empty-state"><strong>No automations yet</strong><p>A common first one assigns new leads in turn and creates a follow-up.</p></div>}
    {wf.ok && wf.value.length > 0 && <div className="setlist">{wf.value.map(w => <Link key={w.id} href={`/automations/${w.id}`}><Icon name="bolt" /><span><strong>{w.name}</strong>{w.publishedVersion && <small className="muted">Version {w.publishedVersion}</small>}</span><span className={`badge ${w.enabled ? 'ok' : ''}`}>{w.enabled ? 'Running' : w.publishedVersion ? 'Paused' : 'Draft'}</span></Link>)}</div>}
    {(wips.data ?? []).length > 0 && <section className="stack" style={{ gap: 8 }}><h2>Unfinished</h2><div className="setlist">{(wips.data ?? []).map(x => <Link key={x.id} href={`/automations/${x.workflow_id ?? 'new'}?wip=${x.id}`}><Icon name="bolt" /><span><strong>{x.name}</strong><small className="muted">Only you can see this</small></span><span className="badge">Unfinished</span></Link>)}</div></section>}
    <Card title="Recent runs">{runs.ok ? <RunLog runs={runs.value} showWorkflow /> : <p className="err">{runs.error}</p>}</Card>
    <p className="muted small">Automations run on the background worker. <Link href="/builder/operations">Check that it is running</Link></p>
  </div>;
}
