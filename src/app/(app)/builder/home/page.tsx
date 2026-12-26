import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { canBuild } from '../../../../lib/workspace/resolve';
import { loadDraft, listVersions } from '../../../../lib/workspace/builder';
import { diffConfig, ensureCore } from '../../../../lib/workspace/schema';
import { listWorkflows } from '../../../../lib/automation/service';
import { listInvitations } from '../../../../lib/ux/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Tile, type IconName } from '../../../../components/ui/Icon';
import { toneFor } from '../../../../components/ui/look';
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
  const item = (icon: IconName, title: string, body: string, status: string, href: string) => <Link key={href} href={href}><Tile icon={icon} tone={toneFor(href)} /><span><strong>{title}</strong><small className="muted">{body}</small></span><span className="muted small">{status}</span></Link>;
  const group = (title: string, items: React.ReactNode) => <section className="stack" style={{ gap: 8 }}><h2>{title}</h2><div className="setlist">{items}</div></section>;
  return <div className="stack">
    <PageHeader title="Settings" description={live.businessName} />
    {changes.length > 0 && <Notice title={`${plural(changes.length, 'change')} not published`}>Saved {draftV ? <LocalTime iso={draftV.createdAt} /> : 'earlier'}. Your team does not see {changes.length === 1 ? 'it' : 'them'} yet. <Link href="/builder">Review and publish</Link></Notice>}
    {group('Your business', <>{item('star', 'Name, logo and web address', live.businessName, '', '/builder/business')}</>)}
    {group('What you keep track of', <>
      {item('table', 'Lists and fields', custom.length === 0 ? 'Add your own lists and fields' : custom.map(m => m.label).join(', '), liveV ? `Version ${liveV.revision}` : '', '/builder')}
      {item('lead', 'Lead fields', 'Your own questions on the lead form', '', '/builder/lead-fields')}
      {item('form', 'Forms', 'What people fill in', '', '/builder/forms')}
      {item('pipeline', 'Stages', live.pipeline.stages.join(', '), plural(live.pipeline.stages.length, 'stage'), '/builder/pipeline')}</>)}
    {group('Jobs done for you', <>
      {item('bolt', 'Automations', 'When this happens, do that', wfs.length === 0 ? 'None yet' : [`${enabled} on`, published > 0 ? `${published} paused` : '', draftOnly + (wip.count ?? 0) > 0 ? `${draftOnly + (wip.count ?? 0)} off` : ''].filter(Boolean).join(', '), '/automations')}
      {item('blueprint', 'Blueprints', 'The path every lead follows', '', '/builder/blueprints')}
      {item('clock', 'Schedules', 'Jobs that run every hour, day or week', '', '/builder/schedules')}
      {item('sequence', 'Cadences', 'A set of calls and messages over some days', '', '/builder/cadences')}</>)}
    {group('People', <>
      {item('team', 'Team', 'Add or remove people', pending > 0 ? `${plural(pending, 'invitation')} waiting` : '', '/team')}
      {item('shield', 'Roles', 'What each role can see and do', '', '/team/roles')}</>)}
    {group('Other', <>
      {item('link', 'Connections', 'Website, Meta ads, WhatsApp and payments', '', '/builder/connections')}
      {item('link', 'API and webhooks', 'Connect other software', '', '/builder/api')}
      {item('pulse', 'Background jobs', 'Check that everything is running', '', '/builder/operations')}
      {s.role === 'owner' && item('assistant', 'AI settings', 'How much AI you use', '', '/settings/ai')}</>)}
  </div>;
}
