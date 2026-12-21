import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { appointmentTypes, members, staffHours, timeOff } from '../../../../../lib/operations/service';
import { opsManage } from '../../../../../lib/operations/ops';
import { OpsGate } from '../../../../../components/OpsGate';
import { Card } from '../../../../../components/ui/Card';
import { Notice } from '../../../../../components/ui/Notice';
import { HoursEditor } from '../../../../../components/HoursEditor';
import { OpButton, OpForm } from '../../../../../components/OpForm';
import { ReminderSettings, type ReminderSettingsRow } from '../../../../../components/ReminderSettings';
import { saveReminderSettingsAction } from './actions';
import { PageHeader } from '../../../../../components/ui/PageHeader';

export default async function AppointmentSetup() {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  if (!opsManage(s.role)) return <Notice title="Limited to owners, admins and managers">Ask a manager to change appointment types, working hours or time off.</Notice>;
  return <OpsGate module="appointments" config={s.config} role={s.role}>{await Body(s)}</OpsGate>;
}
async function Body(s: Extract<Awaited<ReturnType<typeof getWorkspaceState>>, { status: 'ready' }>) {
  const db = await supabaseServer(); const [types, team, hours, off] = await Promise.all([appointmentTypes(db, s.organizationId), members(db, s.organizationId), staffHours(db, s.organizationId), timeOff(db, s.organizationId)]);
  const [rem, wa] = await Promise.all([db.from('reminder_settings').select('enabled, offsets, notify_staff, notify_customer, whatsapp_template, whatsapp_language, quiet_from, quiet_to').eq('organization_id', s.organizationId).maybeSingle(), db.from('integration_connections').select('id').eq('organization_id', s.organizationId).eq('provider', 'whatsapp').eq('status', 'connected').limit(1)]);
  const tz = s.config.operations?.appointments?.timezone ?? 'UTC'; const fmt = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' });
  return <div className="stack">
    <PageHeader title="Types and hours" back={{ href: '/work/appointments', label: 'Appointments' }} />
    <Card title="Appointment types" description="Deactivating a type keeps its existing appointments.">
      {types.map(t => <div className="listrow" key={t.id}><div className="row"><strong>{t.name}</strong><span className="muted">{t.duration_minutes} min</span>{!t.active && <span className="badge">Inactive</span>}</div>
        <OpButton fn="appointment_type_save" args={{ p_id: t.id, p_name: t.name, p_duration: t.duration_minutes, p_active: !t.active }} label={t.active ? 'Deactivate' : 'Activate'} /></div>)}
      <OpForm fn="appointment_type_save" fixed={{ p_id: null, p_active: true }} fields={[{ name: 'p_name', label: 'Name', required: true }, { name: 'p_duration', label: 'Duration (minutes)', type: 'number', required: true, step: '5' }]} submit="Add type" message="Type added." /></Card>
    <Card title="Working hours" description="Staff can be booked only inside these hours.">
      <div className="stack" style={{ gap: 10 }}>{team.map(m => <HoursEditor key={m.id} userId={m.id} label={m.email} initial={hours.filter(h => h.user_id === m.id)} />)}</div></Card>
    <Card title="Time off" description="Existing appointments are not cancelled automatically.">
      {off.map(o => <div className="listrow" key={o.id}><div className="row"><strong>{team.find(m => m.id === o.user_id)?.email}</strong><span>{fmt(o.starts_at)} to {fmt(o.ends_at)} <span className="muted">({tz})</span></span>{o.reason && <span className="muted">{o.reason}</span>}</div><OpButton fn="staff_time_off_remove" args={{ p_id: o.id }} label="Remove" /></div>)}
      <OpForm fn="staff_time_off_add_local" fields={[{ name: 'p_user', label: 'Staff', type: 'select', required: true, options: team.map(m => [m.id, m.email]) }, { name: 'p_start_local', label: `From (${tz} time)`, type: 'datetime_local', required: true }, { name: 'p_end_local', label: `Until (${tz} time)`, type: 'datetime_local', required: true }, { name: 'p_reason', label: 'Reason' }]} submit="Add time off" message="Time off added." /></Card>
    <ReminderSettings settings={(rem.data as ReminderSettingsRow | null) ?? null} timezone={tz} whatsappConnected={(wa.data?.length ?? 0) > 0} canEdit={s.role === 'owner' || s.role === 'admin'} action={saveReminderSettingsAction} />
  </div>;
}
