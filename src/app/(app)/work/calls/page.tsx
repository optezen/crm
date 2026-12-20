import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { LocalTime } from '../../../../components/ui/LocalTime';
import { logCallAction } from './actions';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { FormDialog } from '../../../../components/ui/FormDialog';

export default async function CallsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data, error } = await sb
    .from('crm_calls')
    .select('id, phone_number, direction, outcome, duration_sec, notes, called_at')
    .eq('organization_id', s.organizationId)
    .order('called_at', { ascending: false })
    .limit(100);

  const calls = (data ?? []) as { id: string; phone_number: string; direction: string; outcome: string; duration_sec: number; notes: string | null; called_at: string }[];

  if (error) return <div className="stack"><PageHeader title="Calls" /><div className="notice bad" role="alert"><strong>Calls could not be loaded</strong><p>Try again. If it keeps happening, ask your administrator to check that the database is up to date.</p></div></div>;
  const words = (v: string) => (v[0] ?? '').toUpperCase() + v.slice(1).replaceAll('_', ' ');
  const length = (n: number) => (n ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : '-');
  return <div className="stack">
    <PageHeader title="Calls" badge={<span className="muted">{calls.length}</span>} actions={<><a href="/api/export/calls" className="btn">Export</a><FormDialog label="Log call" title="Log a call">
      <form action={logCallAction} className="stack">
        <div className="form-grid">
          <div className="field"><label htmlFor="c-phone">Phone number</label><input id="c-phone" name="phone" type="tel" className="input" required /></div>
          <div className="field"><label htmlFor="c-dir">Direction</label><select id="c-dir" name="direction" className="input" defaultValue="outbound"><option value="outbound">Outbound</option><option value="inbound">Inbound</option></select></div>
          <div className="field"><label htmlFor="c-out">Outcome</label><select id="c-out" name="outcome" className="input" defaultValue="answered"><option value="answered">Answered</option><option value="meeting_booked">Meeting booked</option><option value="no_answer">No answer</option><option value="voicemail">Voicemail</option><option value="busy">Busy</option><option value="wrong_number">Wrong number</option></select></div>
          <div className="field"><label htmlFor="c-sec">Duration (seconds)</label><input id="c-sec" name="duration_sec" type="number" min={0} className="input" /></div>
          <div className="field wide"><label htmlFor="c-notes">Notes</label><textarea id="c-notes" name="notes" className="input" /></div>
        </div><div><button className="btn primary">Save call</button></div></form></FormDialog></>} />
    {calls.length === 0 ? <div className="card empty-state"><strong>No calls logged</strong><p>Log a call to keep its outcome and notes.</p></div>
      : <div className="table-wrap" role="region" aria-label="Calls" tabIndex={0}><table><thead><tr><th scope="col">Phone</th><th scope="col">Direction</th><th scope="col">Outcome</th><th scope="col">Notes</th><th scope="col">Time</th><th scope="col" className="right">Duration</th></tr></thead>
        <tbody>{calls.map(c => <tr key={c.id}><td><strong>{c.phone_number}</strong></td><td>{words(c.direction)}</td><td><span className={`badge ${c.outcome === 'meeting_booked' || c.outcome === 'answered' ? 'ok' : ''}`}>{words(c.outcome)}</span></td><td className="muted">{c.notes}</td><td><LocalTime iso={c.called_at} /></td><td className="right">{length(c.duration_sec)}</td></tr>)}</tbody></table></div>}
  </div>;
}
