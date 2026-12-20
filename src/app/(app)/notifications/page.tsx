import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { notificationPrefs, categoryLabel } from '../../../lib/ux/service';
import { Card } from '../../../components/ui/Card';
import { Notice } from '../../../components/ui/Notice';
import { LocalTime } from '../../../components/ui/LocalTime';
import { PrefsForm, ReadToggle } from '../../../components/ux/PrefsForm';
import { setReadAction } from './actions';
import { PageHeader } from '../../../components/ui/PageHeader';

/** One inbox for task and lead assignments, overdue follow-ups and automation messages. In-app only: no email, push or WhatsApp delivery is claimed or performed here. */
export default async function Notifications({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null; const sp = await searchParams; const only = sp.filter === 'unread';
  const db = await supabaseServer();
  await db.rpc('notifications_generate_overdue', { p_org: s.organizationId });
  const [list, prefs] = await Promise.all([db.from('notifications').select('id, title, body, link, category, read_at, created_at').eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(100), notificationPrefs(db, s.organizationId)]);
  if (list.error) return <Notice title="Notifications could not be loaded">Please try again.</Notice>;
  const all = (list.data ?? []).filter(n => (n.category === 'automation' ? prefs.automation : true)); const unread = all.filter(n => !n.read_at).length; const shown = only ? all.filter(n => !n.read_at) : all;
  return <div className="stack">
    <PageHeader title="Notifications" actions={<>
      <nav className="seg" aria-label="Filter"><Link href="/notifications" aria-current={!only ? 'page' : undefined}>All</Link><Link href="/notifications?filter=unread" aria-current={only ? 'page' : undefined}>Unread ({unread})</Link></nav>
      {unread > 0 && <form action={async () => { 'use server'; await setReadAction(null, true); }}><button className="btn">Mark all as read</button></form>}</>} />
    <div className="split">
    <Card title="">
      {shown.length === 0 ? <p className="muted">{only ? 'No unread notifications.' : 'No notifications yet. Assignments and overdue follow-ups appear here.'}</p>
        : <ul className="list">{shown.map(n => <li key={n.id} className="row between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}><div className="grow"><div className="row">{n.link ? <Link href={n.link}><strong>{n.title}</strong></Link> : <strong>{n.title}</strong>}{!n.read_at && <span className="badge accent">New</span>}</div>{n.body && <div className="muted">{n.body}</div>}<div className="muted small">{categoryLabel[n.category] ?? n.category}, <LocalTime iso={n.created_at} /></div></div><ReadToggle id={n.id} read={!!n.read_at} /></li>)}</ul>}
    </Card>
    <Card title="Notify me about" description="In-app only. This applies to you, not your team."><PrefsForm prefs={prefs} /></Card>
    </div>
  </div>;
}
