'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { runLeadMacroAction } from '../../app/(app)/work/leads/macro-actions';
import { LEAD_MACROS } from '../../lib/crm/macros';
import { Menu } from '../ui/Menu';

/** Logs a common call outcome: adds the note and schedules the follow-up in one step. */
export function LeadMacrosBar({ leadId }: { leadId: string }) {
  const router = useRouter(); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [isPending, startTransition] = useTransition();
  function trigger(m: (typeof LEAD_MACROS)[number]) {
    setMsg(null);
    startTransition(async () => {
      const res = await runLeadMacroAction({ leadId, macroName: m.name });
      if (!res.ok) { setMsg({ ok: false, text: res.error }); return; }
      setMsg({ ok: true, text: 'Note saved and follow-up added.' }); router.refresh();
    });
  }
  return <><Menu summary={isPending ? 'Saving…' : 'Log outcome'}><div className="menu-head">Adds a note and a follow-up</div>{LEAD_MACROS.map(m => <button key={m.name} type="button" disabled={isPending} onClick={e => { e.currentTarget.closest('details')!.open = false; trigger(m); }}>{m.label}</button>)}</Menu>
    {msg && <span role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'ok' : 'err'}>{msg.text}</span>}</>;
}
