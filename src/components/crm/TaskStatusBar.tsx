'use client';
import { useState, useTransition } from 'react';
import { bulkTasksAction } from '../../app/(app)/tasks/actions';
import { TASK_STATUSES } from '../../lib/crm/task-labels';

/** A to-do's status as one row of buttons: the current one is filled, any other is one click. */
export function TaskStatusBar({ taskId, current }: { taskId: string; current: string }) {
  const [pending, start] = useTransition(); const [err, setErr] = useState<string | null>(null);
  return <div><ol className="stepper" aria-label="Status">{TASK_STATUSES.map(([k, l]) => <li key={k}><button type="button" disabled={pending} aria-current={k === current ? 'step' : undefined} className={k === current ? 'now' : ''}
    onClick={() => { if (k !== current) start(async () => { const r = await bulkTasksAction([taskId], { taskStatus: k }); setErr(r?.error ?? null); }); }}>{l}</button></li>)}</ol>
    {err && <p className="err" role="alert">{err}</p>}</div>;
}
