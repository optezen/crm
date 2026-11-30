import Link from 'next/link';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { getBlueprint } from '../../../../../lib/blueprints/service';
import { DEFAULT_LEAD_BLUEPRINT } from '../../../../../lib/blueprints/types';
import { StudioNav } from '../../../../../components/studio/StudioNav';
import { BlueprintStudio } from '../../../../../components/studio/BlueprintStudio';

export default async function BlueprintDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;

  const isNew = id === 'new';
  const existing = isNew ? null : await getBlueprint(s.organizationId, id);

  const pipelineStages = s.config.pipeline?.stages ?? DEFAULT_LEAD_BLUEPRINT.states;
  const initialDefinition = existing?.draft?.definition ?? existing?.published?.definition ?? {
    ...DEFAULT_LEAD_BLUEPRINT,
    states: pipelineStages.length >= 2 ? pipelineStages : DEFAULT_LEAD_BLUEPRINT.states,
    transitions: pipelineStages.length >= 2
      ? pipelineStages.slice(0, -1).map((from, idx) => ({
          id: `step_${idx + 1}`,
          name: `Move to ${pipelineStages[idx + 1]}`,
          from,
          to: pipelineStages[idx + 1],
          before: { roles: ['owner', 'admin', 'manager', 'employee'] as const },
          during: { require_note: idx === 0 },
          after: {},
        }))
      : DEFAULT_LEAD_BLUEPRINT.transitions,
  };

  const leadFields = [
    { key: 'summary', label: 'Summary' },
    { key: 'assigned_to', label: 'Assignee' },
  ];

  return (
    <div className="stack">
      <StudioNav current="blueprints" />
      <nav className="wfs-crumb" aria-label="Blueprint navigation">
        <Link href="/builder/blueprints">← All blueprints</Link>
        <span className="muted">Optezen Blueprint Studio</span>
      </nav>
      <BlueprintStudio
        initialId={existing?.blueprint.id ?? null}
        initialName={existing?.blueprint.name ?? 'Sales Process Blueprint'}
        initialModuleKey={existing?.blueprint.module_key ?? 'leads'}
        initialStageField={existing?.blueprint.stage_field ?? 'stage'}
        initialEnabled={existing?.blueprint.enabled ?? false}
        publishedVersion={existing?.blueprint.published_version ?? null}
        initialDefinition={initialDefinition}
        availableFields={leadFields}
      />
    </div>
  );
}
