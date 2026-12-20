import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { listSchedules } from '../../../../lib/schedules/service';
import { summarizeSchedule } from '../../../../lib/schedules/evaluate';
import { StudioNav } from '../../../../components/studio/StudioNav';
import { Card } from '../../../../components/ui/Card';

export default async function SchedulesPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const canEdit = s.role === 'owner' || s.role === 'admin';
  const schedules = await listSchedules(s.organizationId);

  return (
    <div className="stack">
      <StudioNav current="schedules" />
      <div className="top">
        <div>
          <span className="eyebrow">Optezen Builder Studio</span>
          <h1>Scheduled & Branched Workflows</h1>
          <p className="muted">
            Run recurring jobs (hourly, daily, weekly, or relative to any date field) with IF / ELSE IF / ELSE conditional branches and AI drafting.
          </p>
        </div>
        {canEdit && (
          <Link href="/builder/schedules/new" className="btn primary">
            + New Schedule
          </Link>
        )}
      </div>

      {schedules.length === 0 ? (
        <Card
          title="No scheduled workflows yet"
          description="Create a recurring or date-field workflow visually or describe it to Optezen AI."
        >
          {canEdit && (
            <Link href="/builder/schedules/new" className="btn primary">
              Create Scheduled Workflow
            </Link>
          )}
        </Card>
      ) : (
        <div className="grid">
          {schedules.map((sc) => (
            <Card
              key={sc.id}
              title={sc.name}
              description={summarizeSchedule(sc.schedule_kind, sc.cron_config, sc.branches)}
            >
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={`badge ${sc.enabled ? 'done' : ''}`}>
                  {sc.enabled ? 'Active' : 'Paused'}
                </span>
                <Link href={`/builder/schedules/${sc.id}`} className="btn">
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
