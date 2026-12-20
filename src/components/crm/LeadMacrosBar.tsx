'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { runLeadMacroAction } from '../../app/(app)/work/leads/macro-actions';
import { LEAD_MACROS } from '../../lib/crm/macros';

export function LeadMacrosBar({ leadId }: { leadId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function trigger(m: (typeof LEAD_MACROS)[number]) {
    setMsg(null);
    startTransition(async () => {
      const res = await runLeadMacroAction({
        leadId,
        macroName: m.name,
      });
      if (!res.ok) { setMsg(res.error); return; }
      setMsg(`Ran macro "${m.name}" — logged note + follow-up task.`);
      router.refresh();
    });
  }

  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>1-CLICK MACROS:</span>
      {LEAD_MACROS.map((m) => (
        <button key={m.name} type="button" className="btn" style={{ fontSize: 12, padding: '5px 10px' }} disabled={isPending} onClick={() => trigger(m)}>
          {m.name}
        </button>
      ))}
      {msg && <span className="muted" style={{ fontSize: 12 }}>{msg}</span>}
    </div>
  );
}
