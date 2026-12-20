import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { listDashboards } from '../../../lib/analytics/service';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Icon } from '../../../components/ui/Icon';

export default async function Dashboards() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const all = await listDashboards(await supabaseServer(), s.organizationId); const mine = all.filter(d => d.visibility === 'personal'), shared = all.filter(d => d.visibility === 'organization');
  const tabs = [['shared', 'Shared', shared], ['mine', 'Only me', mine]] as const;
  return <div className="stack">
    <PageHeader title="Dashboards" actions={<Link className="btn primary" href="/dashboards/new">New dashboard</Link>} />
    {all.length === 0 ? <div className="card empty-state"><strong>No dashboards yet</strong><p>Build one from your records, or open a ready-made report.</p><Link className="btn" href="/reports">Open reports</Link></div>
      : tabs.filter(([, , l]) => l.length > 0).map(([k, title, l]) => <section key={k} className="stack" style={{ gap: 8 }}><h2>{title}</h2><div className="setlist">{l.map(d => <Link key={d.id} href={`/dashboards/${d.id}`}><Icon name="chart" /><span><strong>{d.name}</strong>{d.description && <small className="muted">{d.description}</small>}</span><span className="muted small">{d.visibility === 'organization' && d.owner_id === s.userId ? 'Shared by you' : ''}</span></Link>)}</div></section>)}
  </div>;
}
