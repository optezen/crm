import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Card } from '../../../../components/ui/Card';
import { LocalTime } from '../../../../components/ui/LocalTime';
import { logCallAction } from './actions';

export default async function CallsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data } = await sb
    .from('crm_calls')
    .select('id, phone_number, direction, outcome, duration_sec, notes, called_at')
    .eq('organization_id', s.organizationId)
    .order('called_at', { ascending: false })
    .limit(100);

  const calls = (data ?? []) as { id: string; phone_number: string; direction: string; outcome: string; duration_sec: number; notes: string | null; called_at: string }[];

  return (
    <div className="stack">
      <div className="top">
        <div>
          <span className="eyebrow">Work Mode · Activities</span>
          <h1>Call Logs ({calls.length})</h1>
          <p className="muted">Log inbound and outbound calls with outcomes, duration, and notes.</p>
        </div>
        <a href="/api/export/calls" className="btn">Export CSV</a>
      </div>

      <Card title="+ Log a Call">
        <form action={logCallAction} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input name="phone" className="input" placeholder="Phone number *" required style={{ flex: 1, minWidth: 150 }} />
          <select name="direction" className="input" defaultValue="outbound">
            <option value="outbound">Outbound</option>
            <option value="inbound">Inbound</option>
          </select>
          <select name="outcome" className="input" defaultValue="answered">
            <option value="answered">Answered</option>
            <option value="meeting_booked">Meeting Booked</option>
            <option value="no_answer">No Answer</option>
            <option value="voicemail">Voicemail</option>
            <option value="busy">Busy</option>
            <option value="wrong_number">Wrong Number</option>
          </select>
          <input name="duration_sec" type="number" min={0} className="input" placeholder="Duration (sec)" style={{ width: 130 }} />
          <input name="notes" className="input" placeholder="Call summary / outcome notes" style={{ flex: 2, minWidth: 200 }} />
          <button type="submit" className="btn primary">Save Call</button>
        </form>
      </Card>

      {calls.length > 0 && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--line, #e2e8f0)' }}>
                <th style={{ padding: '10px 14px' }}>Phone</th>
                <th style={{ padding: '10px 14px' }}>Direction</th>
                <th style={{ padding: '10px 14px' }}>Outcome</th>
                <th style={{ padding: '10px 14px' }}>Duration</th>
                <th style={{ padding: '10px 14px' }}>Notes</th>
                <th style={{ padding: '10px 14px' }}>Time</th>
              </tr>
            </thead>
            <tbody>
              {calls.map((c) => (
                <tr key={c.id} style={{ borderBottom: '1px solid var(--line, #f1f5f9)' }}>
                  <td style={{ padding: '10px 14px', fontWeight: 600 }}>{c.phone_number}</td>
                  <td style={{ padding: '10px 14px', textTransform: 'capitalize' }}>{c.direction}</td>
                  <td style={{ padding: '10px 14px' }}><span className={`badge ${c.outcome === 'meeting_booked' || c.outcome === 'answered' ? 'done' : ''}`}>{c.outcome.replace('_', ' ')}</span></td>
                  <td style={{ padding: '10px 14px' }}>{c.duration_sec}s</td>
                  <td style={{ padding: '10px 14px' }}>{c.notes || '—'}</td>
                  <td style={{ padding: '10px 14px' }} className="muted"><LocalTime iso={c.called_at} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
