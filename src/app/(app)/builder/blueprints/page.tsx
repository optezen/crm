import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { listBlueprints } from '../../../../lib/blueprints/service';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Tile } from '../../../../components/ui/Icon';

export default async function BlueprintsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const canEdit = s.role === 'owner' || s.role === 'admin';
  const blueprints = await listBlueprints(s.organizationId);

  return <div className="stack">
    <PageHeader title="Blueprints" description="The path a lead follows, and what people must do at each step." actions={canEdit && <Link href="/builder/blueprints/new" className="btn primary">New blueprint</Link>} />
    {blueprints.length === 0 ? <div className="card empty-state"><strong>No blueprints yet</strong><p>A blueprint shows your team what to do next with every lead.</p>{canEdit && <Link href="/builder/blueprints/new" className="btn primary">Make your first one</Link>}</div>
      : <div className="setlist">{blueprints.map(x => <Link key={x.id} href={`/builder/blueprints/${x.id}`}><Tile icon="blueprint" tone={x.enabled ? 'cyan' : 'plain'} /><span><strong>{x.name}</strong><small className="muted">{x.module_key[0]!.toUpperCase() + x.module_key.slice(1)}</small></span><span className={`badge ${x.enabled ? 'ok' : ''}`}>{x.enabled ? 'On' : x.published_version ? 'Paused' : 'Off'}</span></Link>)}</div>}
  </div>;
}
