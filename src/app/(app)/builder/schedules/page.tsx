import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { listSchedules } from '../../../../lib/schedules/service';
import { summarizeSchedule } from '../../../../lib/schedules/evaluate';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Icon, Tile } from '../../../../components/ui/Icon';

export default async function SchedulesPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const canEdit = s.role === 'owner' || s.role === 'admin';
  const schedules = await listSchedules(s.organizationId);

  return <div className="stack">
    <PageHeader title="Schedules" description="Run steps hourly, daily, weekly or around a date." actions={canEdit && <Link href="/builder/schedules/new" className="btn primary">New schedule</Link>} />
    {schedules.length === 0 ? <div className="card empty-state"><strong>No schedules yet</strong></div>
      : <div className="setlist">{schedules.map(x => <Link key={x.id} href={`/builder/schedules/${x.id}`}><Tile icon="clock" tone={x.enabled ? 'aqua' : 'plain'} /><span><strong>{x.name}</strong><small className="muted">{summarizeSchedule(x.schedule_kind, x.cron_config, x.branches)}</small></span><span className={`badge ${x.enabled ? 'ok' : ''}`}>{x.enabled ? 'On' : 'Paused'}</span></Link>)}</div>}
  </div>;
}
