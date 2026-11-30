import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { listBlueprints } from '../../../../lib/blueprints/service';
import { StudioNav } from '../../../../components/studio/StudioNav';
import { Card } from '../../../../components/ui/Card';

export default async function BlueprintsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const canEdit = s.role === 'owner' || s.role === 'admin';
  const blueprints = await listBlueprints(s.organizationId);

  return (
    <div className="stack">
      <StudioNav current="blueprints" />
      <div className="top">
        <div>
          <span className="eyebrow">Optezen Builder Studio</span>
          <h1>Process Blueprints</h1>
          <p className="muted">
            Design guided state machines with Before, During, and After transition rules, checklists, SLA escalations, and AI-assisted drafting.
          </p>
        </div>
        {canEdit && (
          <Link href="/builder/blueprints/new" className="btn primary">
            + New Blueprint
          </Link>
        )}
      </div>

      {blueprints.length === 0 ? (
        <Card
          title="No blueprints yet"
          description="Create your first Process Blueprint visually or describe your sales process to Optezen AI."
        >
          {canEdit && (
            <Link href="/builder/blueprints/new" className="btn primary">
              Create Sales Blueprint
            </Link>
          )}
        </Card>
      ) : (
        <div className="grid">
          {blueprints.map((bp) => (
            <Card
              key={bp.id}
              title={bp.name}
              description={`Module: ${bp.module_key} · Stage field: ${bp.stage_field}`}
            >
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={`badge ${bp.enabled ? 'done' : ''}`}>
                  {bp.enabled ? `Live (v${bp.published_version})` : bp.published_version ? `Paused (v${bp.published_version})` : 'Draft'}
                </span>
                <Link href={`/builder/blueprints/${bp.id}`} className="btn">
                  Open Studio →
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
