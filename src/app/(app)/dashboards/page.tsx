import Link from 'next/link';
import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { listDashboards } from '../../../lib/analytics/service';
import { PageHeader } from '../../../components/ui/PageHeader';
import { LocalTime } from '../../../components/ui/LocalTime';
import { Icon } from '../../../components/ui/Icon';

export default async function Dashboards() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const all = await listDashboards(await supabaseServer(), s.organizationId); const mine = all.filter(d => d.visibility === 'personal'), shared = all.filter(d => d.visibility === 'organization');
  const table = (title: string, l: typeof all) => l.length > 0 && <section className="lt-card" key={title}>
    <div className="lt-bar"><strong>{title}</strong></div>
    <div className="table-wrap" role="region" aria-label={title} tabIndex={0}><table className="lt-table lib-table"><thead><tr><th scope="col">Dashboard</th><th scope="col">Made by</th><th scope="col">Last changed</th></tr></thead>
      <tbody>{l.map(d => <tr key={d.id}><td><span className="lib-name"><Icon name="chart" size={17} /><span><Link href={`/dashboards/${d.id}`} className="lt-name">{d.name}</Link>{d.description && <small className="muted">{d.description}</small>}</span></span></td><td>{d.owner_id === s.userId ? 'You' : 'A teammate'}</td><td><LocalTime iso={d.updated_at} /></td></tr>)}</tbody></table></div></section>;
  return <div className="stack">
    <PageHeader title="Dashboards" actions={<Link className="btn primary" href="/dashboards/new">New dashboard</Link>} />
    {all.length === 0 ? <div className="card empty-state"><strong>No dashboards yet</strong><p>Build one from your records, or open a ready-made report.</p><Link className="btn" href="/reports">Open reports</Link></div>
      : <>{table('Everyone can see', shared)}{table('Only you can see', mine)}</>}
  </div>;
}
