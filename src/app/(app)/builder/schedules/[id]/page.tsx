import Link from 'next/link';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { getSchedule } from '../../../../../lib/schedules/service';
import { DEFAULT_SCHEDULE_BRANCHES } from '../../../../../lib/schedules/types';
import { ScheduleStudio } from '../../../../../components/studio/ScheduleStudio';
import { Icon } from '../../../../../components/ui/Icon';

export default async function ScheduleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;

  const existing = id === 'new' ? null : await getSchedule(s.organizationId, id);

  return (
    <div className="stack">
      <Link className="crumb" href="/builder/schedules"><Icon name="back" size={14} />Schedules</Link>
      <ScheduleStudio
        initialId={existing?.id ?? null}
        initialName={existing?.name ?? 'Daily lead check'}
        initialDescription={existing?.description ?? ''}
        initialKind={existing?.schedule_kind ?? 'daily'}
        initialCron={existing?.cron_config ?? { hour: 9, minute: 0 }}
        initialBranches={existing?.branches ?? DEFAULT_SCHEDULE_BRANCHES}
        initialEnabled={existing?.enabled ?? false}
      />
    </div>
  );
}
