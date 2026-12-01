import Link from 'next/link';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { getSchedule } from '../../../../../lib/schedules/service';
import { DEFAULT_SCHEDULE_BRANCHES } from '../../../../../lib/schedules/types';
import { StudioNav } from '../../../../../components/studio/StudioNav';
import { ScheduleStudio } from '../../../../../components/studio/ScheduleStudio';

export default async function ScheduleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;

  const existing = id === 'new' ? null : await getSchedule(s.organizationId, id);

  return (
    <div className="stack">
      <StudioNav current="schedules" />
      <nav className="wfs-crumb" aria-label="Schedule navigation">
        <Link href="/builder/schedules">← All schedules</Link>
        <span className="muted">Optezen Scheduled Workflows</span>
      </nav>
      <ScheduleStudio
        initialId={existing?.id ?? null}
        initialName={existing?.name ?? 'Daily Stale Lead Check'}
        initialDescription={existing?.description ?? ''}
        initialKind={existing?.schedule_kind ?? 'daily'}
        initialCron={existing?.cron_config ?? { hour: 9, minute: 0 }}
        initialBranches={existing?.branches ?? DEFAULT_SCHEDULE_BRANCHES}
        initialEnabled={existing?.enabled ?? false}
      />
    </div>
  );
}
