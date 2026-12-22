// One set of plain words for a to-do's status and priority, used by the list, the board and the to-do page. The keys are what the database stores.
export const TASK_STATUSES = [['not_started', 'Not started'], ['in_progress', 'In progress'], ['waiting', 'Waiting'], ['deferred', 'On hold'], ['completed', 'Done']] as const;
export const TASK_PRIORITIES = [['highest', 'Very high'], ['high', 'High'], ['normal', 'Normal'], ['low', 'Low']] as const;
export const TASK_REPEATS = [['', 'Does not repeat'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month']] as const;
const find = (list: readonly (readonly [string, string])[], key: string | null | undefined, other: string) => list.find(([k]) => k === (key ?? ''))?.[1] ?? other;
export const taskStatusLabel = (k: string | null | undefined) => find(TASK_STATUSES, k, 'Not started');
export const taskPriorityLabel = (k: string | null | undefined) => find(TASK_PRIORITIES, k, 'Normal');
export const taskRepeatLabel = (k: string | null | undefined) => find(TASK_REPEATS, k, 'Does not repeat');
/** The status to show, also for rows saved before a status existed. */
export const taskStatusOf = (t: { status: string; task_status?: string | null }) => t.status === 'done' ? 'completed' : t.task_status ?? 'not_started';

export type DueBucket = 'late' | 'today' | 'tomorrow' | 'week' | 'later' | 'done';
export const DUE_BUCKETS: [DueBucket, string][] = [['late', 'Late'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'Next 7 days'], ['later', 'Later'], ['done', 'Done']];
/** Which heading a to-do sits under. Dates are YYYY-MM-DD in the workspace's time zone. */
export function dueBucket(due: string, today: string, done: boolean): DueBucket {
  if (done) return 'done';
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400_000);
  return days < 0 ? 'late' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : days <= 7 ? 'week' : 'later';
}
