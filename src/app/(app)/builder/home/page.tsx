import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { canBuild } from '../../../../lib/workspace/resolve';
import { loadDraft, listVersions } from '../../../../lib/workspace/builder';
import { diffConfig, ensureCore } from '../../../../lib/workspace/schema';
import { listWorkflows } from '../../../../lib/automation/service';
import { listInvitations } from '../../../../lib/ux/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Icon, type IconName } from '../../../../components/ui/Icon';
import { Notice } from '../../../../components/ui/Notice';
import { LocalTime } from '../../../../components/ui/LocalTime';
import { PageHeader } from '../../../../components/ui/PageHeader';

/** Builder overview: what is LIVE versus what is only a saved DRAFT, in every area, with one place to start. All numbers are read from the workspace; nothing is sample data. */
export default async function BuilderHome() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (!canBuild(s.role)) return <Notice title="Settings are limited to owners and admins">Ask an owner or admin to change the workspace.</Notice>;
  const db = await supabaseServer();
  const [draft, versions, wf, inv, wip] = await Promise.all([loadDraft(db, s.organizationId), listVersions(db, s.organizationId), listWorkflows(db, s.organizationId), listInvitations(db, s.organizationId),
    db.from('automation_wip').select('id', { count: 'exact', head: true }).eq('organization_id', s.organizationId)]);
  const live = ensureCore(s.config); const draftCfg = draft.ok && draft.value ? ensureCore(draft.value) : null; const changes = draftCfg ? diffConfig(live, draftCfg) : [];
  const liveV = versions.ok ? versions.value.find(v => v.status === 'published') : undefined, draftV = versions.ok ? versions.value.find(v => v.status === 'draft') : undefined;
  const custom = live.modules.filter(m => !['overview', 'leads'].includes(m.key) && m.status === 'active');
  const wfs = wf.ok ? wf.value : []; const enabled = wfs.filter(w => w.enabled).length, published = wfs.filter(w => w.publishedVersion && !w.enabled).length, draftOnly = wfs.filter(w => !w.publishedVersion).length;
  const pending = (inv.ok ? inv.value : []).filter(i => i.status === 'pending' && new Date(i.expires_at) > new Date()).length;
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const item = (icon: IconName, title: string, body: string, status: string, href: string) => <Link key={href} href={href}><Icon name={icon} /><span><strong>{title}</strong><small className="muted">{body}</small></span><span className="muted small">{status}</span></Link>;
  const group = (title: string, items: React.ReactNode) => <section className="stack" style={{ gap: 8 }}><h2>{title}</h2><div className="setlist">{items}</div></section>;
  return <div className="stack">
    <PageHeader title="Settings" description={live.businessName} />
    {changes.length > 0 && <Notice title={`${plural(changes.length, 'change')} not published`}>Saved {draftV ? <LocalTime iso={draftV.createdAt} /> : 'earlier'}. Your team does not see {changes.length === 1 ? 'it' : 'them'} yet. <Link href="/builder">Review and publish</Link></Notice>}
    {group('Workspace', <>
      {item('table', 'Modules', custom.length === 0 ? 'Add modules and fields' : custom.map(m => m.label).join(', '), liveV ? `Version ${liveV.revision}` : '', '/builder')}
      {item('form', 'Forms', 'Fields, order and sections on each record', '', '/builder/forms')}
      {item('pipeline', 'Pipeline', live.pipeline.stages.join(', '), plural(live.pipeline.stages.length, 'stage'), '/builder/pipeline')}</>)}
    {group('Automation', <>
      {item('bolt', 'Automations', 'Run steps when a record changes', wfs.length === 0 ? 'None yet' : [`${enabled} running`, published > 0 ? `${published} paused` : '', draftOnly + (wip.count ?? 0) > 0 ? `${draftOnly + (wip.count ?? 0)} draft` : ''].filter(Boolean).join(', '), '/automations')}
      {item('blueprint', 'Blueprints', 'Required steps when a lead changes stage', '', '/builder/blueprints')}
      {item('clock', 'Schedules', 'Hourly, daily and weekly jobs', '', '/builder/schedules')}
      {item('sequence', 'Cadences', 'Follow-up sequences over several days', '', '/builder/cadences')}</>)}
    {group('People', <>
      {item('team', 'Team', 'Members and invitations', pending > 0 ? `${plural(pending, 'invitation')} waiting` : '', '/team')}
      {item('shield', 'Roles', 'What each role can see and do', '', '/team/roles')}</>)}
    {group('System', <>
      {item('link', 'Connections', 'Website, Meta ads, WhatsApp and payments', '', '/builder/connections')}
      {item('link', 'API and webhooks', 'Connect other software', '', '/builder/api')}
      {item('pulse', 'Operations', 'Background jobs and failures', '', '/builder/operations')}
      {s.role === 'owner' && item('assistant', 'AI settings', 'Usage, limits and prices', '', '/settings/ai')}</>)}
  </div>;
}
