import { Fragment } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { appointment, appointmentLog, appointmentTypes, contactNames, freeSlots, members } from '../../../../../lib/operations/service';
import { OpsGate } from '../../../../../components/OpsGate';
import { Card } from '../../../../../components/ui/Card';
import { OpButton, OpForm } from '../../../../../components/OpForm';
import { SlotPicker } from '../../../../../components/SlotPicker';
import { PageHeader } from '../../../../../components/ui/PageHeader';

export default async function AppointmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string }> }) {
  const { id } = await params; const sp = await searchParams; const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <OpsGate module="appointments" config={s.config} role={s.role}>{await Body(s, id, sp.date)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>, id: string, date?: string) {
  const db = await supabaseServer(); const a = await appointment(db, s.organizationId, id); if (!a) notFound();
  const tz = s.config.operations?.appointments?.timezone ?? 'UTC'; const [types, team, log, names] = await Promise.all([appointmentTypes(db, s.organizationId), members(db, s.organizationId), appointmentLog(db, s.organizationId, id), contactNames(db, a.contact_id ? [a.contact_id] : [])]);
  const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' });
  const open = a.status === 'scheduled' || a.status === 'confirmed'; const slots = open && date && a.staff_id && /^\d{4}-\d{2}-\d{2}$/.test(date) ? await freeSlots(db, s.organizationId, a.staff_id, a.type_id, date) : [];
  const fields = s.config.operations?.appointments?.fields?.filter(f => !f.archived) ?? [];
  return <div className="stack">
    <PageHeader title={types.find(t => t.id === a.type_id)?.name ?? 'Appointment'} back={{ href: '/work/appointments', label: 'Appointments' }} badge={<span className={`badge ${a.status === 'cancelled' || a.status === 'no_show' ? 'late' : a.status === 'completed' || a.status === 'confirmed' ? 'ok' : ''}`}>{a.status.replace('_', ' ')}</span>} description={`${when(a.starts_at)} to ${new Date(a.ends_at).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' })} (${tz})`} actions={open && <>
      <OpButton fn="appointment_finish" args={{ p_id: a.id, p_outcome: 'no_show', p_notes: null }} label="No-show" confirmText="Record a no-show?" message="Recorded." />
      {a.status === 'scheduled' && <OpButton fn="appointment_confirm" args={{ p_id: a.id }} label="Confirm" message="Confirmed." />}
      <OpButton fn="appointment_finish" args={{ p_id: a.id, p_outcome: 'completed', p_notes: null }} label="Mark completed" kind="primary" confirmText="Mark this appointment as completed?" message="Completed." /></>} />
    <div className="rec"><div className="stack">
      <Card title="Details"><dl className="kv">
        <dt>Customer</dt><dd>{a.contact_id ? names.get(a.contact_id) ?? 'Customer' : 'None'}{a.lead_id && <>, <Link href={`/work/leads/${a.lead_id}`}>open lead</Link></>}</dd>
        <dt>Staff</dt><dd>{a.staff_id ? team.find(m => m.id === a.staff_id)?.email : 'Unassigned'}</dd>
        {fields.filter(f => a.custom[f.key] !== undefined).map(f => <Fragment key={f.key}><dt>{f.label}</dt><dd>{String(a.custom[f.key])}</dd></Fragment>)}
        {a.reschedule_count > 0 && <><dt>Rescheduled</dt><dd>{a.reschedule_count} {a.reschedule_count === 1 ? 'time' : 'times'}</dd></>}
        {a.cancel_reason && <><dt>Cancelled</dt><dd>{a.cancel_reason}</dd></>}
        {!open && a.notes && <><dt>Notes</dt><dd>{a.notes}</dd></>}
      </dl></Card>
      {open && <Card title="Notes"><OpForm fn="appointment_set_notes" fixed={{ p_id: a.id, p_custom: null }} fields={[{ name: 'p_notes', label: 'Notes', type: 'textarea', defaultValue: a.notes ?? '', wide: true }]} submit="Save notes" message="Notes saved." /></Card>}
      <Card title="History"><ol className="timeline">{log.map((l, i) => <li key={i}><p>{(l.action[0] ?? '').toUpperCase() + l.action.slice(1).replaceAll('_', ' ')}{l.from_start && l.to_start ? ` from ${when(l.from_start)} to ${when(l.to_start)}` : ''}{l.note ? `: ${l.note}` : ''}</p><small className="muted">{when(l.created_at)}</small></li>)}</ol></Card>
    </div>
    {open && <div className="stack">
      {a.staff_id && <Card title="Reschedule">
        <form className="inline" action={`/work/appointments/${a.id}`}><div className="field"><label htmlFor="rd">New day</label><input id="rd" name="date" type="date" className="input" required defaultValue={date ?? ''} /></div><button className="btn">Show times</button></form>
        {date && <div style={{ marginTop: 12 }}><SlotPicker fn="appointment_reschedule" fixed={{ p_id: a.id, p_staff: null }} slots={slots.map(x => ({ start: x.slot_start, end: x.slot_end }))} tz={tz} /></div>}</Card>}
      <Card title="Cancel"><OpForm fn="appointment_cancel" fixed={{ p_id: a.id }} fields={[{ name: 'p_reason', label: 'Reason', type: 'text' }]} submit="Cancel appointment" message="Cancelled." /></Card>
    </div>}</div>
  </div>;
}
