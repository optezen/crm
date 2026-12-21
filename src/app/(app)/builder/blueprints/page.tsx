import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { listBlueprints } from '../../../../lib/blueprints/service';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Icon } from '../../../../components/ui/Icon';

export default async function BlueprintsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const canEdit = s.role === 'owner' || s.role === 'admin';
  const blueprints = await listBlueprints(s.organizationId);

  return <div className="stack">
    <PageHeader title="Blueprints" description="Control who can move a record between stages, and what they must fill in." actions={canEdit && <Link href="/builder/blueprints/new" className="btn primary">New blueprint</Link>} />
    {blueprints.length === 0 ? <div className="card empty-state"><strong>No blueprints yet</strong></div>
      : <div className="setlist">{blueprints.map(x => <Link key={x.id} href={`/builder/blueprints/${x.id}`}><Icon name="blueprint" /><span><strong>{x.name}</strong><small className="muted">{`${x.module_key[0]!.toUpperCase()}${x.module_key.slice(1)}${x.published_version ? `, version ${x.published_version}` : ''}`}</small></span><span className={`badge ${x.enabled ? 'ok' : ''}`}>{x.enabled ? 'Live' : x.published_version ? 'Paused' : 'Draft'}</span></Link>)}</div>}
  </div>;
}
