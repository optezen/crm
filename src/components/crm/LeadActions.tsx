'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { runLeadMacroAction } from '../../app/(app)/work/leads/macro-actions';
import { cloneLeadAction, deleteLeadAction, logCallAction } from '../../app/(app)/work/leads/actions';
import { LEAD_MACROS } from '../../lib/crm/macros';
import { ActionForm } from '../ui/ActionForm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { ConsultDialog } from './Consult';

/** Everything on a lead that is not one of the main buttons. Note and task jump to their own box on the page, ready to type in; the call outcomes add a note and a follow-up in one step. */
export function LeadActions({ leadId, history, canEdit, canBook, canLog, canDelete, name = 'this lead', phone }: { leadId: string; history: boolean; canEdit: boolean; canBook: boolean; canLog: boolean; canDelete?: boolean; name?: string; phone?: string | null }) {
  const router = useRouter(); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [booking, setBooking] = useState(false); const [dialog, setDialog] = useState<'call' | 'delete' | null>(null); const [busy, start] = useTransition();
  const go = (id: string, section: string, what: string) => {
    setMsg(null);
    if (history) return router.push(`/work/leads/${leadId}#${section}`); // the boxes are on the Overview tab
    const box = document.getElementById(id);
    if (!box) return setMsg({ ok: true, text: `${what} is hidden on your page. Turn it back on in Customize layout.` });
    for (let d = box.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
    box.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    box.focus({ preventScroll: true });
  };
  const log = (m: (typeof LEAD_MACROS)[number]) => { setMsg(null); start(async () => {
    const r = await runLeadMacroAction({ leadId, macroName: m.name });
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: 'Note saved and to-do added.' }); router.refresh();
  }); };
  const copy = () => { setMsg(null); start(async () => { const r = await cloneLeadAction(leadId); if (r?.error) setMsg({ ok: false, text: r.error }); }); };
  const remove = () => { setMsg(null); start(async () => { const r = await deleteLeadAction(leadId); setDialog(null); if (r?.error) setMsg({ ok: false, text: r.error }); }); };
  if (!canEdit && !canLog) return null;
  return <>{canEdit && <button type="button" className="btn" onClick={() => go('lf-fullName', 'details', 'The details form')}>Edit</button>}<Menu summary={busy ? 'Saving…' : <>Actions<Icon name="down" size={14} /></>}>
    {canEdit && <>
      <button type="button" data-close onClick={() => go('note', 'notes', 'The note box')}><Icon name="form" />Add note</button>
      <button type="button" data-close onClick={() => go('title', 'open-activities', 'The task box')}><Icon name="check" />Add task</button>
      {canBook && <button type="button" data-close aria-haspopup="dialog" onClick={() => setBooking(true)}><Icon name="calendar" />Book consultation</button>}
      <button type="button" data-close aria-haspopup="dialog" onClick={() => setDialog('call')}><Icon name="phone" />Log a call</button></>}
    {canLog && <>{canEdit && <hr />}<div className="menu-head">After a call: adds a note and a to-do</div>
      {LEAD_MACROS.map(m => <button key={m.name} type="button" data-close disabled={busy} onClick={() => log(m)}>{m.label}</button>)}</>}
    {canEdit && <><hr /><button type="button" data-close disabled={busy} onClick={copy}><Icon name="plus" />Clone lead</button>
      {canDelete && <button type="button" data-close className="danger" aria-haspopup="dialog" onClick={() => setDialog('delete')}><Icon name="close" />Delete lead</button>}</>}
  </Menu>
    <ConsultDialog leadId={leadId} open={booking} onClose={() => setBooking(false)} />
    <Dialog open={dialog === 'call'} onClose={() => setDialog(null)} label="Log a call"><div className="dlg-head"><h2>Log a call</h2><button type="button" className="btn quiet icon-only" aria-label="Close" onClick={() => setDialog(null)}><Icon name="close" /></button></div>
      <ActionForm action={logCallAction} submit="Save call" resetOnSuccess><input type="hidden" name="leadId" value={leadId} /><div className="form-grid">
        <Field id="lc-phone" name="phone" label="Phone number" type="tel" required defaultValue={phone ?? ''} />
        <div className="field"><label htmlFor="lc-dir">Who called</label><select id="lc-dir" name="direction" className="input"><option value="outbound">We called them</option><option value="inbound">They called us</option></select></div>
        <div className="field"><label htmlFor="lc-out">How it went</label><select id="lc-out" name="outcome" className="input"><option value="answered">Answered</option><option value="meeting_booked">Meeting booked</option><option value="no_answer">No answer</option><option value="voicemail">Left a voicemail</option><option value="busy">Busy</option><option value="wrong_number">Wrong number</option></select></div>
        <Field id="lc-min" name="minutes" label="Minutes" type="number" min={0} max={1440} step="any" inputMode="decimal" />
        <div className="field wide"><label htmlFor="lc-notes">Notes</label><textarea id="lc-notes" name="notes" className="input" rows={3} maxLength={1000} /></div></div></ActionForm></Dialog>
    <Dialog open={dialog === 'delete'} onClose={() => setDialog(null)} label="Delete lead"><h2>Delete {name}?</h2><p>The lead, its notes and its to-dos are removed for everyone. This cannot be undone.</p>
      <div className="row"><button type="button" className="btn danger" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete lead'}</button><button type="button" className="btn" disabled={busy} onClick={() => setDialog(null)}>Keep it</button></div></Dialog>
    {msg && <p role={msg.ok ? 'status' : 'alert'} className={`ld-msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</p>}</>;
}
