import type { BlueprintDefinition, BlueprintRole, BlueprintTransition } from './types';

export interface BlueprintValidationResult {
  ok: boolean;
  errors: string[];
}

const VALID_ROLES = new Set<string>(['owner', 'admin', 'manager', 'employee']);
const ID_RE = /^[a-z0-9_-]{1,40}$/;

/** Pure validator mirroring public.blueprint_validate() in 0028_blueprints.sql. */
export function validateBlueprint(def: unknown): BlueprintValidationResult {
  const errors: string[] = [];
  if (!def || typeof def !== 'object') return { ok: false, errors: ['Blueprint definition must be an object.'] };
  const d = def as Partial<BlueprintDefinition>;

  if (!Array.isArray(d.states) || d.states.length < 2 || d.states.length > 20) {
    errors.push('A blueprint needs between 2 and 20 states.');
  }
  const states = new Set<string>();
  if (Array.isArray(d.states)) {
    for (const raw of d.states) {
      const s = typeof raw === 'string' ? raw.trim() : '';
      if (!s || s.length > 80) errors.push('Every state needs a name (1–80 characters).');
      else if (states.has(s)) errors.push(`Duplicate state "${s}".`);
      else states.add(s);
    }
  }

  if (!Array.isArray(d.transitions) || d.transitions.length < 1 || d.transitions.length > 60) {
    errors.push('A blueprint needs between 1 and 60 transitions.');
  }
  const tids = new Set<string>();
  if (Array.isArray(d.transitions)) {
    for (const tr of d.transitions) {
      if (!tr || typeof tr !== 'object') { errors.push('Invalid transition.'); continue; }
      if (!tr.id || !ID_RE.test(tr.id)) errors.push(`Transition "${tr.name || '?'}" needs a valid id.`);
      else if (tids.has(tr.id)) errors.push(`Duplicate transition id "${tr.id}".`);
      else tids.add(tr.id);

      const name = typeof tr.name === 'string' ? tr.name.trim() : '';
      if (!name || name.length > 60) errors.push(`Transition "${tr.id || '?'}" needs a name (1–60 characters).`);
      if (!tr.common && (!tr.from || !states.has(tr.from))) errors.push(`Transition "${name || tr.id}" has an unknown source state.`);
      if (!tr.to || !states.has(tr.to)) errors.push(`Transition "${name || tr.id}" has an unknown target state.`);
      if (!tr.common && tr.from && tr.from === tr.to) errors.push(`Transition "${name || tr.id}" cannot start and end in the same state.`);

      if (tr.before?.roles) {
        for (const r of tr.before.roles) {
          if (!VALID_ROLES.has(r)) errors.push(`Transition "${name || tr.id}" has an unknown role "${r}".`);
        }
      }
    }
  }

  if (d.slas !== undefined) {
    if (!Array.isArray(d.slas) || d.slas.length > 20) errors.push('Invalid SLA rules.');
    else {
      for (const sla of d.slas) {
        if (!sla.state || !states.has(sla.state)) errors.push(`SLA refers to an unknown state "${sla.state || '?'}".`);
        if (typeof sla.hours !== 'number' || sla.hours < 1 || sla.hours > 720) errors.push('SLA hours must be between 1 and 720.');
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/** Returns transitions available to a user from a given current state. */
export function availableTransitions(
  def: BlueprintDefinition,
  currentState: string,
  userRole: BlueprintRole,
  isOwner: boolean,
  allowedStates?: readonly string[],
): BlueprintTransition[] {
  return def.transitions.filter((tr) => {
    if (tr.to === currentState) return false;
    if (allowedStates && !allowedStates.includes(tr.to)) return false;
    if (!tr.common && tr.from !== currentState) return false;
    if (tr.before?.roles?.length && !tr.before.roles.includes(userRole)) return false;
    if (tr.before?.only_owner && !isOwner && userRole !== 'owner' && userRole !== 'admin') return false;
    return true;
  });
}

/** Plain-English summary of a Blueprint for Builder Studio. */
export function summarizeBlueprint(def: BlueprintDefinition): string {
  const nStates = def.states.length;
  const nTrans = def.transitions.length;
  const nCommon = def.transitions.filter((t) => t.common).length;
  const nSlas = def.slas?.length ?? 0;
  const parts = [
    `${nStates} states (${def.states.join(' → ')})`,
    `${nTrans} transition${nTrans === 1 ? '' : 's'}${nCommon ? ` (${nCommon} common)` : ''}`,
  ];
  if (nSlas) parts.push(`${nSlas} SLA escalation${nSlas === 1 ? '' : 's'}`);
  return `Optezen Blueprint: ${parts.join(' · ')}.`;
}

/** Pure dry-run simulator: checks if a transition would succeed with the given sample input. */
export function simulateTransition(
  def: BlueprintDefinition,
  opts: {
    currentState: string;
    transitionId: string;
    role: BlueprintRole;
    isOwner: boolean;
    fields: Record<string, string>;
    note?: string;
    checkedItems?: string[];
  },
): { ok: boolean; reasons: string[]; nextState?: string; afterSummary: string[] } {
  const tr = def.transitions.find((t) => t.id === opts.transitionId);
  if (!tr) return { ok: false, reasons: ['Transition not found.'], afterSummary: [] };
  const reasons: string[] = [];

  if (!tr.common && tr.from !== opts.currentState) {
    reasons.push(`Only allowed from "${tr.from}" (current state is "${opts.currentState}").`);
  }
  if (tr.before?.roles?.length && !tr.before.roles.includes(opts.role)) {
    reasons.push(`Role "${opts.role}" is not permitted (allowed: ${tr.before.roles.join(', ')}).`);
  }
  if (tr.before?.only_owner && !opts.isOwner && opts.role !== 'owner' && opts.role !== 'admin') {
    reasons.push('Only the record owner (or admin/owner) can run this transition.');
  }
  for (const f of tr.during?.mandatory_fields ?? []) {
    if (!opts.fields[f]?.trim()) reasons.push(`Mandatory field "${f}" is missing.`);
  }
  if (tr.during?.require_note && !opts.note?.trim()) {
    reasons.push('A transition note is required.');
  }
  const checked = new Set(opts.checkedItems ?? []);
  for (const item of tr.during?.checklist ?? []) {
    if (!checked.has(item)) reasons.push(`Checklist item "${item}" is not checked.`);
  }

  const afterSummary: string[] = [];
  if (tr.after?.create_task?.title) {
    afterSummary.push(`Create task "${tr.after.create_task.title}" (due in ${tr.after.create_task.due_in_days}d)`);
  }
  if (tr.after?.notify?.title) {
    afterSummary.push(`Send notification "${tr.after.notify.title}"`);
  }
  const nextSla = def.slas?.find((s) => s.state === tr.to);
  if (nextSla) {
    afterSummary.push(`Start ${nextSla.hours}h SLA timer (escalates to ${nextSla.escalate_role ?? 'manager'})`);
  }

  return { ok: reasons.length === 0, reasons, nextState: reasons.length === 0 ? tr.to : undefined, afterSummary };
}
