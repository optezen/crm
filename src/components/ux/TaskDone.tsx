'use client';
import { useActionState, useState } from 'react';
import { completeTaskAction } from '../../app/(app)/work/leads/actions';
import { Icon } from '../ui/Icon';
import type { FormState } from '../ui/ActionForm';

/** Finish a to-do in one tap. The database needs an outcome, so it is "Completed" unless the person adds a note. Works without touch gestures or drag and drop. */
export function TaskDone({ taskId, title, compact }: { taskId: string; title: string; compact?: boolean }) {
  const [state, run, pending] = useActionState<FormState, FormData>(completeTaskAction, null); const [note, setNote] = useState(false);
  if (state?.ok) return <span className="ok" role="status">Done</span>;
  return <form action={run} className="task-done"><input type="hidden" name="taskId" value={taskId} />
    {note ? <><label className="sr-only" htmlFor={`o-${taskId}`}>Outcome for {title}</label><input id={`o-${taskId}`} name="outcome" className="input" defaultValue="Completed" maxLength={200} autoFocus onFocus={e => e.currentTarget.select()} /></>
      : <><input type="hidden" name="outcome" value="Completed" /><button type="button" className={compact ? 'ic' : 'btn quiet'} title="Add note" aria-label={`Add a note to “${title}”`} onClick={() => setNote(true)}>{compact ? <Icon name="pencil" size={17} /> : 'Add note'}</button></>}
    <button className={compact ? 'btn done sm' : 'btn done'} disabled={pending} aria-label={`Mark “${title}” done`}><Icon name="tick" />{pending ? 'Saving' : 'Done'}</button>
    {state?.error && <span className="err" role="alert">{state.error}</span>}</form>;
}
