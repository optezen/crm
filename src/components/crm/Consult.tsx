'use client';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { bookConsultation, consultSetup, consultSlots, type ConsultChoice, type ConsultSetup } from '../../app/(app)/work/leads/consult-actions';

export type ConsultValue = Omit<ConsultChoice, 'leadId'> & { later: boolean };
export const emptyConsult: ConsultValue = { date: '', time: '', later: false };
export const consultReady = (v: ConsultValue) => v.later || !!v.slot || !!(v.date && v.time);

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nextDays = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return { key: iso(d), top: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', { weekday: 'short' }), day: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }; });

/** Day first, then the free times for that day. Typing another time is always possible. */
export function ConsultFields({ value, onChange, allowLater = true }: { value: ConsultValue; onChange: (v: ConsultValue) => void; allowLater?: boolean }) {
  const [setup, setSetup] = useState<ConsultSetup | null>(null); const [slots, setSlots] = useState<{ start: string; end: string }[] | null>(null); const [own, setOwn] = useState(false);
  const days = nextDays(7);
  const set = (p: Partial<ConsultValue>) => onChange({ ...value, ...p });
  useEffect(() => { let on = true; consultSetup().catch(() => null).then(s => { if (!on) return; const x = s ?? { calendar: false, tz: 'UTC', types: [], team: [], me: '' }; setSetup(x); onChange({ ...value, typeId: x.types[0]?.id, staffId: x.team.find(m => m.id === x.me)?.id ?? x.team[0]?.id, date: value.date || days[0].key }); }); return () => { on = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const { typeId, staffId, date } = value; const calendar = !!setup?.calendar;
  useEffect(() => { if (!calendar || !typeId || !staffId || !date) return; let on = true; setSlots(null);
    consultSlots(staffId, typeId, date).catch(() => []).then(s => { if (on) setSlots(s.filter(x => Date.parse(x.start) > Date.now())); }); return () => { on = false; }; }, [calendar, typeId, staffId, date]);
  if (!setup) return <p className="muted" role="status">Loading free times</p>;
  const at = (s: string) => new Date(s).toLocaleTimeString('en-GB', { timeZone: setup.tz, hour: 'numeric', minute: '2-digit', hour12: true });
  const typing = !calendar || own;
  return <div className="cs">
    {!value.later && <>
      {calendar && <div className="form-grid">
        {setup.types.length > 1 && <div className="field"><label htmlFor="cs-type">Type</label><select id="cs-type" className="input" value={typeId} onChange={e => set({ typeId: e.target.value, slot: undefined })}>{setup.types.map(t => <option key={t.id} value={t.id}>{t.name}, {t.minutes} min</option>)}</select></div>}
        {setup.team.length > 1 && !own && <div className="field"><label htmlFor="cs-staff">With</label><select id="cs-staff" className="input" value={staffId} onChange={e => set({ staffId: e.target.value, slot: undefined })}>{setup.team.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></div>}
      </div>}
      <div className="field"><span className="cs-lbl" id="cs-day">Day</span>
        <div className="cs-days" role="group" aria-labelledby="cs-day">{days.map(d => <button key={d.key} type="button" aria-pressed={date === d.key} onClick={() => set({ date: d.key, slot: undefined })}><small>{d.top}</small>{d.day}</button>)}</div>
        <input type="date" className="input" aria-label="Another day" value={date} min={days[0].key} onChange={e => set({ date: e.target.value, slot: undefined })} /></div>
      {typing ? <div className="field"><label htmlFor="cs-time">Time</label><input id="cs-time" type="time" className="input" step={300} value={value.time} onChange={e => set({ time: e.target.value, slot: undefined })} /></div>
        : <div className="field"><span className="cs-lbl" id="cs-free">Free times</span>
          {slots === null ? <p className="muted" role="status">Checking the calendar</p> : slots.length === 0 ? <p className="muted">No free times on this day. Pick another day, or type a time.</p>
            : <div className="cs-slots" role="group" aria-labelledby="cs-free">{slots.map(s => <button key={s.start} type="button" aria-pressed={value.slot === s.start} onClick={() => set({ slot: s.start, time: '' })}>{at(s.start)}</button>)}</div>}</div>}
      {calendar && <button type="button" className="btn quiet sm cs-own" onClick={() => { setOwn(!own); set({ slot: undefined, time: '' }); }}>{own ? 'Show free times' : 'Type a different time'}</button>}
      {calendar && <p className="muted small">Times are in {setup.tz}.</p>}
    </>}
    {allowLater && <label className="chk"><input type="checkbox" checked={value.later} onChange={e => set({ later: e.target.checked })} />I will set the time later</label>}
  </div>;
}

/** Asks when, books it, then runs `after` (for example the stage change). A booking that worked is never made twice when `after` fails. */
export function ConsultDialog({ leadId, open, onClose, title = 'When is the consultation?', submit = 'Book', allowLater = false, after, intro }: { leadId: string; open: boolean; onClose: () => void; title?: string; submit?: string; allowLater?: boolean; after?: () => Promise<string | null | undefined>; intro?: ReactNode }) {
  const [v, setV] = useState(emptyConsult); const [booked, setBooked] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, start] = useTransition();
  useEffect(() => { if (open) { setV(emptyConsult); setBooked(false); setErr(null); } }, [open]);
  const go = () => start(async () => {
    setErr(null);
    if (!v.later && !booked) { const { later: _, ...c } = v; const r = await bookConsultation({ leadId, ...c }); if (!r.ok) { setErr(r.error); return; } setBooked(true); }
    const e = await after?.(); if (e) { setErr(e); return; }
    onClose();
  });
  return <Dialog open={open} onClose={() => { if (!busy) onClose(); }} label={title}>{open && <>
    <div className="dlg-head"><h2>{title}</h2><button type="button" className="btn quiet icon-only" aria-label="Close" disabled={busy} onClick={onClose}><Icon name="close" /></button></div>
    {intro}
    <ConsultFields value={v} onChange={setV} allowLater={allowLater} />
    {err && <p className="err" role="alert">{err}</p>}
    <div className="row"><button type="button" className="btn primary" disabled={busy || !consultReady(v)} onClick={go}>{busy ? 'Saving' : submit}</button><button type="button" className="btn quiet" disabled={busy} onClick={onClose}>Cancel</button></div>
  </>}</Dialog>;
}

/** "Book consultation" on the lead page. */
export function BookConsultation({ leadId, className = 'btn' }: { leadId: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="calendar" size={16} />Book consultation</button><ConsultDialog leadId={leadId} open={open} onClose={() => setOpen(false)} /></>;
}
