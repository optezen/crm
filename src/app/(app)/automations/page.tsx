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

export default async function Automations() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (!canBuild(s.role)) return <Notice title="Automations are limited to owners and admins">Ask an owner or admin to set up or review automations.</Notice>;
  const db = await supabaseServer();
  const [wf, runs, wips] = await Promise.all([listWorkflows(db, s.organizationId), listRuns(db, s.organizationId, undefined, 20), db.from('automation_wip').select('id, name, workflow_id, updated_at').eq('organization_id', s.organizationId).order('updated_at', { ascending: false }).limit(20)]);
  return <div className="stack">
    <PageHeader title="Automations" description="Jobs Optezen does for you, by itself." actions={<Link className="btn primary" href="/automations/new">New automation</Link>} />
    {!wf.ok && <Notice title="Automations could not be loaded">{wf.error}</Notice>}
    {wf.ok && wf.value.length === 0 && <div className="card empty-state"><strong>No automations yet</strong><p>Try this one first: when a new lead comes in, give it to someone and remind them to call.</p><Link className="btn primary" href="/automations/new">Make your first one</Link></div>}
    {wf.ok && wf.value.length > 0 && <div className="setlist">{wf.value.map(w => <Link key={w.id} href={`/automations/${w.id}`}><Tile icon="bolt" tone={w.enabled ? 'blue' : 'plain'} /><strong>{w.name}</strong><span className={`badge ${w.enabled ? 'ok' : ''}`}>{w.enabled ? 'On' : w.publishedVersion ? 'Paused' : 'Off'}</span></Link>)}</div>}
    {(wips.data ?? []).length > 0 && <section className="stack" style={{ gap: 8 }}><h2>Not finished yet</h2><div className="setlist">{(wips.data ?? []).map(x => <Link key={x.id} href={`/automations/${x.workflow_id ?? 'new'}?wip=${x.id}`}><Tile icon="pencil" tone="plain" /><span><strong>{x.name}</strong><small className="muted">Only you can see this</small></span><Icon name="next" /></Link>)}</div></section>}
    <Card title="What they have done">{runs.ok ? <RunLog runs={runs.value} showWorkflow /> : <p className="err">{runs.error}</p>}</Card>
    <p className="muted small">Automations run on the background worker. <Link href="/builder/operations">Check that it is running</Link></p>
  </div>;
}
