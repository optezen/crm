import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { canBuild } from '../../../lib/workspace/resolve';
import { supabaseServer } from '../../../lib/supabase/server';
import { listRuns, listWorkflows } from '../../../lib/automation/service';
import { ACTION_LABEL, TRIGGERS, type AutomationDefinition } from '../../../lib/automation/types';
import { RuleSwitch } from '../../../components/automation/RuleSwitch';
import { Icon } from '../../../components/ui/Icon';
import { LocalTime } from '../../../components/ui/LocalTime';
import { Notice } from '../../../components/ui/Notice';
import { PageHeader } from '../../../components/ui/PageHeader';
import { RunLog } from './RunLog';

const VIEWS = [['', 'All rules'], ['active', 'On'], ['paused', 'Off'], ['draft', 'Not finished']] as const;
const whenText = (d: AutomationDefinition | undefined) => d ? `${TRIGGERS.find(t => t.event === d.trigger.event)?.label ?? d.trigger.event}` : 'Not chosen yet';
const thenText = (d: AutomationDefinition | undefined) => { const a = d?.actions ?? []; if (!a.length) return 'Nothing yet'; const first = ACTION_LABEL[a[0]!.type]?.replace(' (round-robin)', '') ?? a[0]!.type; return a.length > 1 ? `${first}, and ${a.length - 1} more` : first; };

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
  const history = statusFilter === 'history';
  const [wf, runs, wips, latest] = await Promise.all([
    listWorkflows(db, s.organizationId),
    listRuns(db, s.organizationId, undefined, 25),
    db.from('automation_wip').select('id, name, workflow_id, updated_at').eq('organization_id', s.organizationId).order('updated_at', { ascending: false }).limit(20),
    db.from('automation_runs').select('workflow_id, created_at').eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(300),
  ]);

  const allRules = wf.ok ? wf.value : [];
  const versions = allRules.length ? await db.from('automation_workflow_versions').select('workflow_id, status, definition').in('workflow_id', allRules.map(w => w.id)).in('status', ['draft', 'published']) : { data: [] };
  // what the rule does now: the published version, or the draft when it was never published
  const defs = new Map<string, AutomationDefinition>(); for (const v of versions.data ?? []) if (v.status === 'published' || !defs.has(v.workflow_id)) defs.set(v.workflow_id, v.definition as AutomationDefinition);
  const lastRun = new Map<string, string>(); for (const r of latest.data ?? []) if (!lastRun.has(r.workflow_id)) lastRun.set(r.workflow_id, r.created_at);
  const failed = runs.ok ? runs.value.filter(r => r.status === 'dead').length : 0;

  const filtered = allRules.filter(w => {
    if (search && !w.name.toLowerCase().includes(search)) return false;
    if (statusFilter === 'active' && !w.enabled) return false;
    if (statusFilter === 'paused' && (w.enabled || !w.publishedVersion)) return false;
    if (statusFilter === 'draft' && w.publishedVersion) return false;
    return true;
  });

  const drafts = wips.data ?? [];
  const tab = (key: string, label: string, n?: number) => <Link key={key} href={key ? `/automations?status=${key}` : '/automations'} aria-current={statusFilter === key ? 'page' : undefined}>{label}{n ? <span>{n}</span> : null}</Link>;

  return <div className="stack">
    <PageHeader title="Workflow rules" description="A rule does a job for you when something happens, like giving a new lead to the next person." actions={<><Link className="btn" href="/builder/schedules">On a schedule</Link><Link className="btn primary" href="/automations/new">New rule</Link></>} />
    <nav className="views" aria-label="Rules">{VIEWS.map(([k, l]) => tab(k, l))}{tab('history', failed ? 'History, failed' : 'History', failed)}</nav>

    {history ? <section className="card">{runs.ok ? <RunLog runs={runs.value} showWorkflow /> : <p className="err">{runs.error}</p>}<p className="muted small" style={{ marginTop: 12 }}>Rules are run in the background. <Link href="/builder/operations">Check that it is working</Link></p></section>
      : !wf.ok ? <Notice title="Rules could not be loaded">{wf.error}</Notice>
      : allRules.length === 0 ? <div className="card empty-state"><strong>No rules yet</strong><p>A good first one: when a new lead comes in, give it to the next person and add a to-do to call.</p><Link className="btn primary" href="/automations/new">Make your first rule</Link></div>
      : <div className="lt-card">
        <form className="lt-bar" action="/automations" role="search">{statusFilter && <input type="hidden" name="status" value={statusFilter} />}<span className="lt-search"><Icon name="search" size={15} /><input className="input" type="search" name="q" defaultValue={sp.q ?? ''} placeholder="Search rules" aria-label="Search rules" /></span></form>
        {filtered.length === 0 ? <div className="empty-state"><strong>No rules here</strong><p>Try another word or view.</p></div>
          : <div className="table-wrap" role="region" aria-label="Workflow rules" tabIndex={0}><table className="lt-table rules-table"><thead><tr><th scope="col">Rule</th><th scope="col">When</th><th scope="col">Then</th><th scope="col">Last run</th><th scope="col">On or off</th></tr></thead>
            <tbody>{filtered.map(w => <tr key={w.id}><td><Link href={`/automations/${w.id}`} className="lt-name">{w.name}</Link></td><td>{whenText(defs.get(w.id))}</td><td>{thenText(defs.get(w.id))}</td><td className="muted">{lastRun.has(w.id) ? <LocalTime iso={lastRun.get(w.id)!} /> : 'Not lately'}</td>
              <td>{w.publishedVersion ? <RuleSwitch id={w.id} name={w.name} on={w.enabled} /> : <span className="badge">Not finished</span>}</td></tr>)}</tbody></table></div>}
      </div>}

    {!history && drafts.length > 0 && <section className="lt-card"><div className="lt-bar"><strong>You started these</strong><span className="muted small">Only you can see them</span></div><ul className="linked pad">{drafts.map(x => <li key={x.id}><Link href={`/automations/${x.workflow_id ?? 'new'}?wip=${x.id}`}>{x.name}</Link><span className="muted"><LocalTime iso={x.updated_at} /></span></li>)}</ul></section>}
  </div>;
}
