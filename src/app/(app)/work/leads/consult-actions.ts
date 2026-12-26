'use server';
import { revalidatePath } from 'next/cache';
import { getCrmContext } from '../../../../lib/crm/context';
import { createTask } from '../../../../lib/crm/service';
import { clock12, zonedToIso } from '../../../../lib/crm/consult';
import { appointmentTypes, freeSlots, members } from '../../../../lib/operations/service';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { callOps } from '../ops-actions';

export type ConsultSetup = { calendar: boolean; tz: string; types: { id: string; name: string; minutes: number }[]; team: { id: string; label: string }[]; me: string };
export type ConsultChoice = { leadId: string; date: string; time: string; typeId?: string; staffId?: string; slot?: string };

/** What the "when is it?" form needs. Without the appointments module (or any appointment type) the form falls back to a plain date and time kept as a to-do. */
export async function consultSetup(): Promise<ConsultSetup> {
  const none: ConsultSetup = { calendar: false, tz: 'UTC', types: [], team: [], me: '' };
  const [s, c] = await Promise.all([getWorkspaceState(), getCrmContext()]); if (s.status !== 'ready' || !c) return none;
  if (!s.config.operations?.appointments?.enabled) return none;
  const [types, team] = await Promise.all([appointmentTypes(c.db, c.organizationId), members(c.db, c.organizationId)]);
  const active = types.filter(t => t.active);
  return { calendar: active.length > 0, tz: c.timeZone ?? 'UTC', me: c.userId, types: active.map(t => ({ id: t.id, name: t.name, minutes: t.duration_minutes })), team: team.map(m => ({ id: m.id, label: m.email.split('@')[0] })) };
}

/** Free times for one person on one day, worked out by the database from working hours, time off and bookings. */
export async function consultSlots(staffId: string, typeId: string, date: string): Promise<{ start: string; end: string }[]> {
  const c = await getCrmContext(); if (!c || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  return (await freeSlots(c.db, c.organizationId, staffId, typeId, date)).map(x => ({ start: x.slot_start, end: x.slot_end }));
}

/** Books the consultation. The database checks the slot again, so two people cannot take the same time. */
export async function bookConsultation(v: ConsultChoice): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const c = await getCrmContext(); if (!c) return { ok: false, error: 'Your session has ended. Please sign in again.' };
  const setup = await consultSetup();
  if (setup.calendar && v.typeId) {
    const start = v.slot || zonedToIso(v.date, v.time, setup.tz); if (!start) return { ok: false, error: 'Choose the day and time.' };
    // A free slot belongs to a person. A time typed by hand is kept without one, because it was not checked against anyone's hours.
    const r = await callOps('appointment_create', { p_type: v.typeId, p_staff: v.slot ? v.staffId || null : null, p_contact: null, p_lead: v.leadId, p_start: start, p_notes: null, p_custom: {} }, 'Booked in the calendar.');
    return r.ok ? { ok: true, message: r.message } : r;
  }
  if (!zonedToIso(v.date, v.time, 'UTC')) return { ok: false, error: 'Choose the day and time.' };
  const r = await createTask(c, { leadId: v.leadId, title: `Consultation at ${clock12(v.time)}`, dueDate: v.date, ownerId: '' }); if (!r.ok) return { ok: false, error: r.error };
  revalidatePath('/work', 'layout');
  return { ok: true, message: 'Saved as a to-do for that day.' };
}
