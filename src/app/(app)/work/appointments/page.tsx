import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { appointmentTypes, appointmentsBetween, contactNames, members } from '../../../../lib/operations/service';
import { opsManage } from '../../../../lib/operations/ops';
import { OpsGate } from '../../../../components/OpsGate';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Icon } from '../../../../components/ui/Icon';

const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export default async function Appointments({ searchParams }: { searchParams: Promise<{ week?: string; staff?: string }> }) {
  const sp = await searchParams; const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  return <OpsGate module="appointments" config={s.config} role={s.role}>{await Body(s, sp)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, sp: { week?: string; staff?: string }) {
  const tz = s.config.operations?.appointments?.timezone ?? 'UTC'; const db = await supabaseServer();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: tz }); const base = /^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? '') ? sp.week! : today;
  const dow = new Date(`${base}T00:00:00Z`).getUTCDay(); const monday = addDays(base, -((dow + 6) % 7)); const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const staffId = /^[0-9a-f-]{36}$/i.test(sp.staff ?? '') ? sp.staff : undefined;
  const [rows, types, team] = await Promise.all([appointmentsBetween(db, s.organizationId, `${addDays(monday, -1)}T00:00:00Z`, new Date(`${addDays(monday, 8)}T00:00:00Z`).toISOString(), staffId), appointmentTypes(db, s.organizationId), members(db, s.organizationId)]);
  const names = await contactNames(db, rows.flatMap(r => (r.contact_id ? [r.contact_id] : [])));
  const key = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz }); const hm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const typeName = new Map(types.map(t => [t.id, t.name])), who = new Map(team.map(m => [m.id, m.email]));
  const q = (week: string) => `?week=${week}${staffId ? `&staff=${staffId}` : ''}`;
  const title = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
  const tone = (st: string) => (st === 'cancelled' || st === 'no_show' ? 'late' : st === 'completed' || st === 'confirmed' ? 'ok' : '');
  return <div className="stack">
    <PageHeader title="Appointments" actions={<>{opsManage(s.role) && <Link className="btn" href="/work/appointments/setup">Types and hours</Link>}<Link className="btn primary" href="/work/appointments/new">Book appointment</Link></>} />
    <div className="toolbar">
      <div className="seg" role="group" aria-label="Week"><Link href={q(addDays(monday, -7))} aria-label="Previous week"><Icon name="back" size={16} /></Link><Link href={q(today)}>This week</Link><Link href={q(addDays(monday, 7))} aria-label="Next week"><Icon name="next" size={16} /></Link></div>
      <strong>{title(monday, { day: 'numeric', month: 'short' })} to {title(days[6]!, { day: 'numeric', month: 'short', year: 'numeric' })}</strong><span className="muted small">{tz} time</span>
      <form className="toolbar end" action="/work/appointments"><input type="hidden" name="week" value={monday} /><label className="sr-only" htmlFor="staff">Staff</label><select id="staff" name="staff" className="input" defaultValue={staffId ?? ''}><option value="">All staff</option>{team.map(m => <option key={m.id} value={m.id}>{m.email}</option>)}</select><button className="btn">Apply</button></form></div>
    <div className="week">{days.map(d => { const list = rows.filter(r => key(r.starts_at) === d); return <section key={d} className={`week-day${d === today ? ' today' : ''}`} aria-label={title(d, { weekday: 'long', day: 'numeric', month: 'long' })}>
      <header><span>{title(d, { weekday: 'short' })}</span><strong>{title(d, { day: 'numeric' })}</strong></header>
      {list.length === 0 ? <p className="muted small">No bookings</p> : list.map(a => <Link key={a.id} className={`appt ${tone(a.status)}`} href={`/work/appointments/${a.id}`}>
        <strong className="num">{hm(a.starts_at)} to {hm(a.ends_at)}</strong><span>{typeName.get(a.type_id) ?? 'Appointment'}</span>
        {a.contact_id && <span className="muted">{names.get(a.contact_id) ?? 'Customer'}</span>}<span className="muted">{a.staff_id ? who.get(a.staff_id) ?? 'Staff' : 'Unassigned'}</span>
        {a.status !== 'scheduled' && <span className={`badge ${tone(a.status)}`}>{a.status.replace('_', ' ')}</span>}</Link>)}</section>; })}</div>
  </div>;
}
