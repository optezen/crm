import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getWorkspaceState } from '../../lib/workspace/service';
import { canBuild } from '../../lib/workspace/resolve';
import { OPS_MODULES, opsAccess, opsEnabled } from '../../lib/operations/ops';
import { AppShell, type NavGroup, type ShellProps } from '../../components/ux/AppShell';
import { SetupNotice } from '../../components/SetupNotice';
import { Notice } from '../../components/ui/Notice';
import { signOut } from './actions';
import { AiPanel } from '../../components/AiPanel';
import { speechAvailable } from '../../lib/ai/speech';
import { aiAvailable } from '../../lib/ai/anthropic';
import { unreadCount } from '../../lib/automation/service';
import { supabaseServer } from '../../lib/supabase/server';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const s = await getWorkspaceState();
  if (s.status === 'unconfigured') return <main className="center"><h1>Optezen</h1><SetupNotice /><p className="muted" style={{ marginTop: 24 }}>You can still <a href="/onboarding">preview onboarding</a>.</p></main>;
  if (s.status === 'unauthenticated') redirect('/login');
  if (s.status === 'no-organization') redirect('/onboarding');
  if (s.status === 'error') return <main className="center"><Notice title="Workspace could not be loaded">{s.message}</Notice></main>;

  const db = await supabaseServer(); const unread = await unreadCount(db, s.organizationId);
  const builder = canBuild(s.role);
  const active = s.config.modules.filter(m => m.status === 'active' && m.key !== 'overview');
  const leads = active.find(m => m.key === 'leads'), custom = active.filter(m => m.key !== 'leads');
  const ops = OPS_MODULES.filter(m => opsEnabled(s.config, m.key) && opsAccess(s.role, m.key));
  const on = (key: string) => ops.some(m => m.key === key); const to = (m: { label: string; href: string }) => ({ label: m.label, href: m.href });
  const groups: NavGroup[] = [
    { title: '', links: [{ label: 'Home', href: '/work' }] },
    { title: 'Sales', links: [...(leads ? [{ label: leads.label, href: '/work/leads' }, { label: 'Calling Queue', href: '/work/leads/queue' }] : []), { label: 'Contacts', href: '/work/contacts' }, { label: 'Accounts', href: '/work/accounts' }, { label: 'Deals', href: '/work/deals' }] },
    { title: 'Activities', links: [{ label: 'Follow-ups', href: '/tasks' }, { label: 'Calls', href: '/work/calls' }, ...ops.filter(m => m.key === 'appointments').map(to)] },
    { title: 'Operations', links: ops.filter(m => m.key !== 'appointments').map(to) },
    { title: 'Records', links: custom.map(m => ({ label: m.label, href: `/work/${m.key}` })) },
    { title: 'Analytics', links: [{ label: 'Dashboards', href: '/dashboards' }, { label: 'Reports', href: '/reports' }] },
  ].filter(g => g.links.length > 0);
  const settings: NavGroup[] = builder ? [
    { title: 'Workspace', links: [{ label: 'Overview', href: '/builder/home' }, { label: 'AI Architect', href: '/onboarding?preview=1' }, { label: 'Modules', href: '/builder' }, { label: 'Forms', href: '/builder/forms' }, { label: 'Pipeline', href: '/builder/pipeline' }] },
    { title: 'Automation', links: [{ label: 'Automations', href: '/automations' }, { label: 'Blueprints', href: '/builder/blueprints' }, { label: 'Schedules', href: '/builder/schedules' }, { label: 'Cadences', href: '/builder/cadences' }] },
    { title: 'People', links: [{ label: 'Team', href: '/team' }, { label: 'Roles', href: '/team/roles' }] },
    { title: 'System', links: [{ label: 'Connections', href: '/builder/connections' }, { label: 'API and webhooks', href: '/builder/api' }, { label: 'Operations', href: '/builder/operations' }, ...(s.role === 'owner' ? [{ label: 'AI settings', href: '/settings/ai' }] : [])] },
  ] : [];
  const create: ShellProps['create'] = [
    ...(leads ? [{ label: 'Lead', href: '/work/leads/new', icon: 'lead' as const }] : []),
    { label: 'Deal', href: '/work/deals?new=1', icon: 'deal' }, { label: 'Account', href: '/work/accounts?new=1', icon: 'account' },
    ...(on('appointments') ? [{ label: 'Appointment', href: '/work/appointments/new', icon: 'calendar' as const }] : []),
    ...(on('billing') ? [{ label: 'Invoice', href: '/work/billing/new', icon: 'receipt' as const }] : []),
    ...custom.slice(0, 5).map(m => ({ label: `${m.label} record`, href: `/work/${m.key}/new`, icon: 'table' as const })),
  ];
  const items = [...new Map([...groups, ...settings].flatMap(g => g.links).concat([{ label: 'Notifications', href: '/notifications' }, { label: 'Account', href: '/account' }, { label: 'Search', href: '/search' }]).map(l => [l.href, l])).values()];
  const { data: auth } = await db.auth.getClaims(); // verified locally from the session token, no extra request
  return <AppShell businessName={s.config.businessName} groups={groups} settings={settings} create={create} unread={unread} items={items} user={{ name: auth?.claims.email ?? 'Signed in', role: s.role[0]!.toUpperCase() + s.role.slice(1) }} signOut={signOut} ai={<AiPanel available={aiAvailable()} role={s.role} voice={speechAvailable()} />}>{children}</AppShell>;
}

export const dynamic = 'force-dynamic'; // reads env + session per request; never prerender
