import { getWorkspaceState } from '../../../lib/workspace/service';
import { getCrmContext } from '../../../lib/crm/context';
import { listMembers, stageCounts } from '../../../lib/crm/service';
import { homeSummary, memberNames } from '../../../lib/ux/service';
import { OPS_MODULES, opsAccess, opsEnabled } from '../../../lib/operations/ops';
import { supabaseServer } from '../../../lib/supabase/server';
import { Notice } from '../../../components/ui/Notice';
import { homeWork, leadSources } from '../../../lib/ux/work';
import { localDay } from '../../../lib/crm/validate';
import { HomeView } from '../../../components/ux/HomeView';
import { aiAvailable } from '../../../lib/ai/anthropic';
import { canBuild } from '../../../lib/workspace/resolve';


/** Work Mode home. Role-aware and built only from the signed-in user's own data: nothing here is sample data, and a module that is off or not allowed for the role is simply absent. */
export default async function Work({ searchParams }: { searchParams: Promise<{ who?: string; setup_incomplete?: string }> }) {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const db = await supabaseServer(); const tz = s.config.operations?.appointments?.timezone ?? 'UTC';
  const leadsOn = s.config.modules.some(m => m.key === 'leads' && m.status === 'active'); const ctx = leadsOn ? await getCrmContext() : null;
  const everyone = s.role !== 'employee' && (await searchParams).who !== 'me';
  const [, h, saved, counts, work, team, sources] = await Promise.all([
    db.rpc('notifications_generate_overdue', { p_org: s.organizationId }),
    homeSummary(db, s.organizationId, tz),
    memberNames(db, s.organizationId),
    ctx && s.role !== 'employee' ? stageCounts(ctx) : null,
    homeWork(db, s.organizationId, everyone ? null : s.userId, localDay(new Date(), tz), tz),
    ctx ? listMembers(ctx) : null,
    ctx && s.role !== 'employee' ? leadSources(db, s.organizationId) : null,
  ]);
  if (!h.ok) return <Notice title="Your home screen could not be loaded">Please refresh the page. If it keeps happening, sign out and back in.</Notice>;
  // People who never saved a display name are shown by the first part of their email, the same way the lead board does it.
  const members = team?.ok ? team.value : []; const fromEmail = (e: string) => { const n = e.split('@')[0]!; return n.charAt(0).toUpperCase() + n.slice(1); }; const names = { ...Object.fromEntries(members.map(m => [m.userId, fromEmail(m.email)])), ...saved };
  const d = { ...h.value, members: Math.max(h.value.members, members.length) }; const manager = s.role !== 'employee'; const builder = canBuild(s.role);
  const custom = s.config.modules.filter(m => m.status === 'active' && !['overview', 'leads'].includes(m.key)).slice(0, 3).map(m => ({ key: m.key, label: m.label }));
  const ops = OPS_MODULES.filter(m => opsEnabled(s.config, m.key) && opsAccess(s.role, m.key));
  return <>
    {(await searchParams).setup_incomplete === 'dashboard' && <Notice title="Your workspace is ready, but the dashboard could not be saved."><a href="/dashboards/new">Create a dashboard</a></Notice>}
    {(await searchParams).setup_incomplete === 'lead-fields' && <Notice title="Your workspace is ready, but the extra lead fields could not be added."><a href="/builder/lead-fields">Add them in Lead fields</a></Notice>}
    <HomeView ask={aiAvailable()} sources={sources} d={d} work={work} everyone={everyone} userId={s.userId} names={names} me={names[s.userId]} manager={manager} builder={builder} leadsOn={leadsOn} tz={tz} apptOn={ops.some(m => m.key === 'appointments')} custom={custom} stages={s.config.pipeline.stages} counts={counts?.ok ? counts.value : null} /></>;
}
