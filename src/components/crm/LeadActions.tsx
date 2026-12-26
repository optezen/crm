'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { runLeadMacroAction } from '../../app/(app)/work/leads/macro-actions';
import { LEAD_MACROS } from '../../lib/crm/macros';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { ConsultDialog } from './Consult';

/** Everything on a lead that is not one of the main buttons. Note and task jump to their own box on the page, ready to type in; the call outcomes add a note and a follow-up in one step. */
export function LeadActions({ leadId, history, canEdit, canBook, canLog }: { leadId: string; history: boolean; canEdit: boolean; canBook: boolean; canLog: boolean }) {
  const router = useRouter(); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [booking, setBooking] = useState(false); const [busy, start] = useTransition();
  const go = (id: string, section: string, what: string) => {
    setMsg(null);
    if (history) return router.push(`/work/leads/${leadId}#${section}`); // the boxes are on the Overview tab
    const box = document.getElementById(id);
    if (!box) return setMsg({ ok: true, text: `${what} is hidden on your page. Turn it back on in Customize layout.` });
    box.closest('details')?.setAttribute('open', '');
    box.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    box.focus({ preventScroll: true });
  };
  const log = (m: (typeof LEAD_MACROS)[number]) => { setMsg(null); start(async () => {
    const r = await runLeadMacroAction({ leadId, macroName: m.name });
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: 'Note saved and to-do added.' }); router.refresh();
  }); };
  if (!canEdit && !canLog) return null;
  return <><Menu summary={busy ? 'Saving…' : <>Actions<Icon name="down" size={14} /></>}>
    {canEdit && <>
      <button type="button" data-close onClick={() => go('note', 'notes', 'The note box')}><Icon name="pencil" />Add note</button>
      <button type="button" data-close onClick={() => go('title', 'open-activities', 'The task box')}><Icon name="check" />Add task</button>
      {canBook && <button type="button" data-close aria-haspopup="dialog" onClick={() => setBooking(true)}><Icon name="calendar" />Book consultation</button>}</>}
    {canLog && <>{canEdit && <hr />}<div className="menu-head">After a call: adds a note and a to-do</div>
      {LEAD_MACROS.map(m => <button key={m.name} type="button" data-close disabled={busy} onClick={() => log(m)}>{m.label}</button>)}</>}
  </Menu>
    <ConsultDialog leadId={leadId} open={booking} onClose={() => setBooking(false)} />
    {msg && <p role={msg.ok ? 'status' : 'alert'} className={`ld-msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</p>}</>;
}
