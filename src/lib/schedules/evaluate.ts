import type { BranchCondition, ScheduleCronConfig, ScheduleKind, WorkflowBranch } from './types';

export function validateSchedule(input: {
  name: string;
  schedule_kind: ScheduleKind;
  cron_config: ScheduleCronConfig;
  branches: WorkflowBranch[];
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.name?.trim() || input.name.trim().length > 80) errors.push('Schedule name must be 1–80 characters.');
  if (!['hourly', 'daily', 'weekly', 'date_field'].includes(input.schedule_kind)) errors.push('Invalid schedule type.');
  if (input.schedule_kind === 'date_field' && !input.cron_config?.date_field?.trim()) {
    errors.push('Date-field schedules require a date field name.');
  }
  if (!Array.isArray(input.branches) || input.branches.length < 1 || input.branches.length > 10) {
    errors.push('Add between 1 and 10 workflow branches.');
  } else {
    for (const b of input.branches) {
      if (!b.label?.trim()) errors.push('Every branch needs a label.');
      if (!Array.isArray(b.actions) || b.actions.length < 1) errors.push(`Branch "${b.label || b.id}" needs at least 1 action.`);
    }
  }
  return { ok: errors.length === 0, errors };
}

function evalCond(c: BranchCondition, rec: Record<string, string | number | undefined>): boolean {
  const raw = rec[c.field];
  const a = raw == null ? '' : String(raw).trim();
  const b = (c.value ?? '').trim();
  switch (c.op) {
    case 'empty': return a === '';
    case 'not_empty': return a !== '';
    case 'eq': return a.toLowerCase() === b.toLowerCase();
    case 'neq': return a.toLowerCase() !== b.toLowerCase();
    case 'contains': return a.toLowerCase().includes(b.toLowerCase());
    case 'gt': return Number(a) > Number(b);
    case 'lt': return Number(a) < Number(b);
    default: return false;
  }
}

/** Evaluates IF / ELSE IF / ELSE branches in order and returns the first matching branch. */
export function evaluateBranches(
  branches: WorkflowBranch[],
  sampleRecord: Record<string, string | number | undefined>,
): { matched: WorkflowBranch | null; trace: { branchId: string; label: string; matched: boolean }[] } {
  const trace: { branchId: string; label: string; matched: boolean }[] = [];
  let matched: WorkflowBranch | null = null;
  for (const b of branches) {
    if (matched) {
      trace.push({ branchId: b.id, label: b.label, matched: false });
      continue;
    }
    const ok = b.is_else || b.conditions.length === 0
      ? true
      : b.match_op === 'or'
        ? b.conditions.some((c) => evalCond(c, sampleRecord))
        : b.conditions.every((c) => evalCond(c, sampleRecord));
    trace.push({ branchId: b.id, label: b.label, matched: ok });
    if (ok) matched = b;
  }
  return { matched, trace };
}

export function summarizeSchedule(kind: ScheduleKind, cfg: ScheduleCronConfig, branches: WorkflowBranch[]): string {
  const hh = String(cfg.hour ?? 9).padStart(2, '0');
  const mm = String(cfg.minute ?? 0).padStart(2, '0');
  const when =
    kind === 'hourly' ? 'Every hour' :
    kind === 'daily' ? `Every day at ${hh}:${mm}` :
    kind === 'weekly' ? `Every week at ${hh}:${mm}` :
    `${Math.abs(cfg.offset_days ?? 0)} day(s) ${(cfg.offset_days ?? 0) < 0 ? 'before' : 'after'} ${cfg.date_field || 'date field'}`;
  return `${when} · ${branches.length} branch${branches.length === 1 ? '' : 'es'} (IF / ELSE).`;
}
