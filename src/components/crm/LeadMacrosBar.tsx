'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { runLeadMacroAction } from '../../app/(app)/work/leads/macro-actions';

const BUILTIN_MACROS = [
  {
    name: 'No Answer — Retry in 2d',
    note: 'Called lead — no answer. Scheduled callback in 2 days.',
    taskTitle: 'Retry call (no answer)',
    taskDueDays: 2,
  },
  {
    name: 'Left Voicemail — Follow up Tomorrow',
    note: 'Left voicemail with callback details.',
    taskTitle: 'Follow up after voicemail',
    taskDueDays: 1,
  },
  {
    name: 'Send Pricing — Check-in 3d',
    note: 'Shared pricing details with lead.',
    taskTitle: 'Follow up on pricing quote',
    taskDueDays: 3,
  },
];

export function LeadMacrosBar({ leadId }: { leadId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function trigger(m: (typeof BUILTIN_MACROS)[number]) {
    setMsg(null);
    startTransition(async () => {
      const res = await runLeadMacroAction({
        leadId,
        macroName: m.name,
        note: m.note,
        taskTitle: m.taskTitle,
        taskDueDays: m.taskDueDays,
      });
      if (!res.ok) { setMsg(res.error); return; }
      setMsg(`Ran macro "${m.name}" — logged note + follow-up task.`);
      router.refresh();
    });
  }

  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>1-CLICK MACROS:</span>
      {BUILTIN_MACROS.map((m) => (
        <button key={m.name} type="button" className="btn" style={{ fontSize: 12, padding: '5px 10px' }} disabled={isPending} onClick={() => trigger(m)}>
          ⚡ {m.name}
        </button>
      ))}
      {msg && <span className="muted" style={{ fontSize: 12 }}>{msg}</span>}
    </div>
  );
}
