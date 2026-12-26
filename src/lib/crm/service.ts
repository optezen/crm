// CRM backend service. No Next.js imports: the UI (server actions / pages) and future integration adapters call the same
// functions with a CrmContext. Reads go through RLS-protected views/tables; every write is a database RPC that
// re-checks membership, role and input, and writes the activity row + domain event in the same transaction.
import { MANAGER_ROLES, PAGE_SIZE, type ActivityRow, type CrmContext, type LeadInput, type LeadListParams, type LeadRow, type MemberRow, type NewLeadInput, type Result, type TaskInput, type TaskRow } from './types.ts';
import { dayBoundary, isUuid, localDay, normalizePhone, pageRange, validateLead, validateNewLead, validateNote, validateOutcome, validateTask } from './validate.ts';
import { parseOwnFields, readOwnValues, validateLeadDetails, validateNewLeadExtras, ownFieldName, type OwnField, type OwnValues } from './lead-details.ts';
import type { Role } from '../workspace/types.ts';

type Err = { code?: string; message: string } | null;
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
/** Only messages raised deliberately by our SQL (22023 invalid, 23505 duplicate, P0002 not found) reach the user. */
function dbError(e: NonNullable<Err>): { ok: false; error: string } {
  if (e.code === '22023' || e.code === '23505' || e.code === 'P0002') return fail(e.message);
  if (e.code === '42501') return fail('You do not have permission to do that.');
  return fail('Something went wrong. Please try again.');
}
const NOT_FOUND = 'Not found.';

type LeadDb = { id: string; stage: string; source: LeadRow['source']; summary: string | null; assigned_to: string | null; created_at: string; updated_at: string; contact_id: string; full_name: string; phone: string | null; email: string | null; open_tasks: number; contact_hidden?: boolean; tags?: string[] | null; call_attempts?: number | null; last_called_at?: string | null; next_due?: string | null; converted?: boolean | null; utm_source?: string | null; utm_medium?: string | null; utm_campaign?: string | null; utm_content?: string | null; company?: string | null; title?: string | null; mobile?: string | null; secondary_email?: string | null; website?: string | null; industry?: string | null; employees_count?: number | null; annual_revenue?: number | string | null; rating?: string | null; email_opt_out?: boolean | null; street?: string | null; city?: string | null; state?: string | null; zip_code?: string | null; country?: string | null; created_by?: string | null; updated_by?: string | null };
const toLead = (r: LeadDb): LeadRow => ({ id: r.id, stage: r.stage, source: r.source, summary: r.summary, assignedTo: r.assigned_to, createdAt: r.created_at, updatedAt: r.updated_at, contactId: r.contact_id, fullName: r.full_name, phone: r.phone, email: r.email, contactHidden: !!r.contact_hidden, openTasks: r.open_tasks,
  tags: r.tags ?? [], callAttempts: r.call_attempts ?? 0, lastCalledAt: r.last_called_at ?? null, nextDue: 'next_due' in r ? r.next_due ?? null : undefined, converted: !!r.converted, utm: { source: r.utm_source ?? null, medium: r.utm_medium ?? null, campaign: r.utm_campaign ?? null, content: r.utm_content ?? null },
  company: r.company ?? null, title: r.title ?? null, mobile: r.mobile ?? null, secondaryEmail: r.secondary_email ?? null, website: r.website ?? null, industry: r.industry ?? null, employeesCount: r.employees_count ?? null, annualRevenue: r.annual_revenue == null ? null : String(r.annual_revenue), rating: r.rating ?? null, emailOptOut: !!r.email_opt_out,
  street: r.street ?? null, city: r.city ?? null, state: r.state ?? null, zipCode: r.zip_code ?? null, country: r.country ?? null, createdBy: r.created_by ?? null, updatedBy: r.updated_by ?? null });

export const isManager = (role: Role) => MANAGER_ROLES.includes(role);

// ---------- reads ----------
export async function listLeads(ctx: CrmContext, p: LeadListParams): Promise<Result<{ rows: LeadRow[]; total: number; page: number; pageCount: number }>> {
  const { from, to } = pageRange(p.page);
  let q = ctx.db.from('crm_lead_list').select('*', { count: 'exact' }).eq('organization_id', ctx.organizationId);
  const stages = p.stages?.length ? p.stages : p.stage ? [p.stage] : [], sources = p.sources?.length ? p.sources : p.source ? [p.source] : [];
  if (stages.length === 1) q = q.eq('stage', stages[0]!); else if (stages.length) q = q.in('stage', stages);
  if (sources.length === 1) q = q.eq('source', sources[0]!); else if (sources.length) q = q.in('source', sources);
  // the filters below read columns added by migration 0047
  const today = localDay(new Date(), ctx.timeZone);
  if (p.todo === 'late') q = q.lt('next_due', today); if (p.todo === 'today') q = q.eq('next_due', today); if (p.todo === 'upcoming') q = q.gt('next_due', today);
  if (p.calls === 'never') q = q.eq('call_attempts', 0); if (p.calls === 'called') q = q.gt('call_attempts', 0);
  if (p.converted) q = q.eq('converted', p.converted === 'yes');
  if (p.tag) q = q.contains('tags', [p.tag]);
  if (p.campaign) q = q.or(`utm_campaign.ilike.%${p.campaign}%,utm_content.ilike.%${p.campaign}%`);
  if (p.email === 'present') q = q.not('email', 'is', null);
  if (p.email === 'missing') q = q.is('email', null);
  if (p.phone === 'present') q = q.not('phone', 'is', null);
  if (p.phone === 'missing') q = q.is('phone', null);
  if (p.followup === 'open') q = q.gt('open_tasks', 0);
  if (p.followup === 'none') q = q.eq('open_tasks', 0);
  for (const [column, from, to] of [['created_at', p.createdFrom, p.createdTo], ['updated_at', p.updatedFrom, p.updatedTo]] as const) {
    if (from && to && from > to) return fail('Choose a start date on or before the end date.');
    if (from) q = q.gte(column, dayBoundary(from, ctx.timeZone));
    if (to) q = q.lt(column, dayBoundary(to, ctx.timeZone, true));
  }
  if (p.assignee === 'unassigned') q = q.is('assigned_to', null);
  else if (p.assignee) q = q.eq('assigned_to', p.assignee === 'me' ? ctx.userId : p.assignee);
  if (p.q) {
    const digits = p.q.replace(/[^0-9+]/g, '');
    q = q.or([`full_name.ilike.%${p.q}%`, `email.ilike.%${p.q}%`, `summary.ilike.%${p.q}%`, ...(digits.length >= 3 ? [`phone.ilike.%${digits}%`] : [])].join(','));
  }
  // ponytail: offset pagination; switch to keyset (created_at, id) if a single organization grows past ~100k leads
  const col = p.sort === 'name' ? 'full_name' : p.sort === 'updated' ? 'updated_at' : p.sort === 'due' ? 'next_due' : 'created_at';
  const { data, count, error } = await q.order(col, { ascending: p.dir === 'asc', ...(p.sort === 'due' ? { nullsFirst: false } : {}) }).order('id').range(from, to);
  if (error) return error.code === '42703' ? fail('This filter needs the latest database update (migration 0047). Ask your administrator to apply it, or clear the filter.') : dbError(error);
  const total = count ?? 0;
  return { ok: true, value: { rows: (data as LeadDb[]).map(toLead), total, page: p.page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) } };
}

export async function getLead(ctx: CrmContext, leadId: string): Promise<Result<{ lead: LeadRow; activities: ActivityRow[]; tasks: TaskRow[] }>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  const { data: lead, error } = await ctx.db.from('crm_lead_list').select('*').eq('organization_id', ctx.organizationId).eq('id', leadId).maybeSingle();
  if (error) return dbError(error);
  if (!lead) return fail(NOT_FOUND); // missing and not-visible look identical
  const [acts, tasks] = await Promise.all([
    ctx.db.from('lead_activities').select('id, kind, body, meta, actor_id, created_at').eq('organization_id', ctx.organizationId).eq('lead_id', leadId).order('created_at', { ascending: false }).order('seq', { ascending: false }).limit(200),
    ctx.db.from('tasks').select('id, lead_id, title, owner_id, due_date, status, outcome, completed_at').eq('organization_id', ctx.organizationId).eq('lead_id', leadId).order('status', { ascending: false }).order('due_date').limit(200),
  ]);
  if (acts.error) return dbError(acts.error);
  if (tasks.error) return dbError(tasks.error);
  return { ok: true, value: {
    lead: toLead(lead as LeadDb),
    activities: acts.data.map(a => ({ id: a.id, kind: a.kind, body: a.body, meta: a.meta ?? {}, actorId: a.actor_id, createdAt: a.created_at })),
    tasks: tasks.data.map(t => ({ id: t.id, leadId: t.lead_id, title: t.title, ownerId: t.owner_id, dueDate: t.due_date, status: t.status, outcome: t.outcome, completedAt: t.completed_at })),
  } };
}

export async function stageCounts(ctx: CrmContext): Promise<Result<Record<string, number>>> {
  const { data, error } = await ctx.db.from('crm_stage_counts').select('stage, n').eq('organization_id', ctx.organizationId);
  if (error) return dbError(error);
  return { ok: true, value: Object.fromEntries(data.map(r => [r.stage, r.n])) };
}

/** My open follow-ups, soonest first, with the lead's name (only leads I can open are joined). */
export async function myOpenTasks(ctx: CrmContext, limit = 8): Promise<Result<(TaskRow & { leadName: string | null })[]>> {
  const { data, error } = await ctx.db.from('tasks').select('id, lead_id, title, owner_id, due_date, status, outcome, completed_at')
    .eq('organization_id', ctx.organizationId).eq('owner_id', ctx.userId).eq('status', 'open').order('due_date').limit(limit);
  if (error) return dbError(error);
  const ids = [...new Set(data.map(t => t.lead_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const l = await ctx.db.from('crm_lead_list').select('id, full_name').eq('organization_id', ctx.organizationId).in('id', ids);
    if (l.error) return dbError(l.error);
    l.data.forEach(r => names.set(r.id, r.full_name));
  }
  return { ok: true, value: data.map(t => ({ id: t.id, leadId: t.lead_id, title: t.title, ownerId: t.owner_id, dueDate: t.due_date, status: t.status, outcome: t.outcome, completedAt: t.completed_at, leadName: names.get(t.lead_id) ?? null })) };
}

export async function listMembers(ctx: CrmContext): Promise<Result<MemberRow[]>> {
  const { data, error } = await ctx.db.rpc('crm_list_members', { p_org: ctx.organizationId });
  if (error) return dbError(error);
  return { ok: true, value: (data as { user_id: string; role: Role; email: string }[]).map(m => ({ userId: m.user_id, role: m.role, email: m.email })) };
}

// ---------- writes ----------
export async function createLead(ctx: CrmContext, raw: Record<string, unknown>): Promise<Result<{ id: string }>> {
  const v = validateNewLead(raw, ctx.stages); if (!v.ok) return v;
  return createLeadValidated(ctx, v.value);
}
async function createLeadValidated(ctx: CrmContext, i: NewLeadInput): Promise<Result<{ id: string }>> {
  const { data, error } = await ctx.db.rpc('crm_create_lead', { p_org: ctx.organizationId, p_full_name: i.fullName, p_phone: i.phone, p_email: i.email, p_source: i.source, p_summary: i.summary, p_stage: i.stage, p_assigned_to: i.assignedTo });
  return error ? dbError(error) : { ok: true, value: { id: data as string } };
}

async function call(ctx: CrmContext, fn: string, args: Record<string, unknown>): Promise<Result<null>> {
  const { error } = await ctx.db.rpc(fn, { p_org: ctx.organizationId, ...args });
  return error ? dbError(error) : { ok: true, value: null };
}

export async function updateLead(ctx: CrmContext, leadId: string, raw: Record<string, unknown>): Promise<Result<null>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  const v = validateLead(raw); if (!v.ok) return v;
  const i: LeadInput = v.value;
  return call(ctx, 'crm_update_lead', { p_lead: leadId, p_full_name: i.fullName, p_phone: i.phone, p_email: i.email, p_source: i.source, p_summary: i.summary });
}
/** The business's own lead fields. None yet, or a database without migration 0061, is an empty list. */
export async function listOwnFields(ctx: Pick<CrmContext, 'db' | 'organizationId'>): Promise<OwnField[]> {
  const { data } = await ctx.db.from('lead_form_fields').select('fields').eq('organization_id', ctx.organizationId).maybeSingle();
  return parseOwnFields(data?.fields);
}
/** What was filled in for those fields, by lead. */
export async function ownValues(ctx: CrmContext, leadIds: string[]): Promise<Map<string, OwnValues>> {
  if (!leadIds.length) return new Map();
  const { data } = await ctx.db.from('leads').select('id, custom').eq('organization_id', ctx.organizationId).in('id', leadIds);
  return new Map((data ?? []).map(r => [r.id as string, (r.custom ?? {}) as OwnValues]));
}
/** Saves the whole lead form in one step: everything, or nothing. Without an id it creates the lead. */
export async function saveLead(ctx: CrmContext, leadId: string | null, raw: Record<string, unknown>): Promise<Result<{ id: string }>> {
  if (leadId !== null && !isUuid(leadId)) return fail(NOT_FOUND);
  const core = leadId === null ? validateNewLead(raw, ctx.stages) : validateLead(raw); if (!core.ok) return core;
  const details = validateLeadDetails(raw); if (!details.ok) return details;
  const own = readOwnValues(raw, await listOwnFields(ctx)); if (!own.ok) return own;
  const extra = leadId === null ? validateNewLeadExtras(raw) : null; if (extra && !extra.ok) return extra;
  const { data, error } = await ctx.db.rpc('crm_save_lead', { p_org: ctx.organizationId, p_lead: leadId, p_core: core.value, p_details: details.value, p_custom: own.value, p_follow_up: extra?.value.followUp ?? null, p_utm: extra?.value.utm ?? null });
  if (!error) return { ok: true, value: { id: data as string } };
  if (error.code !== 'PGRST202') return dbError(error);
  // A database without migration 0061 can still save the basics. Anything more is refused, never quietly dropped.
  if (extra?.value.followUp || extra?.value.utm || Object.values(details.value).some(Boolean)) return fail('The new lead details need the latest database update (0061). Ask your administrator to apply it, or fill in only the name, phone, email, source, stage and description.');
  if (leadId === null) return createLead(ctx, raw);
  const r = await updateLead(ctx, leadId, raw); return r.ok ? { ok: true, value: { id: leadId } } : r;
}
/** Changes one thing on a lead: a standard field by its form name, or one of the business's own as `f_<key>`. Everything else stays as it is. */
export async function saveLeadField(ctx: CrmContext, leadId: string, name: string, value: string): Promise<Result<null>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  const { data: now, error: gone } = await ctx.db.from('crm_lead_list').select('full_name, phone, email, source, summary, contact_hidden').eq('organization_id', ctx.organizationId).eq('id', leadId).maybeSingle();
  if (gone) return dbError(gone); if (!now) return fail(NOT_FOUND);
  if (now.contact_hidden && ['phone', 'email', 'mobile', 'secondaryEmail'].includes(name)) return fail('Contact details are hidden by your role, so they cannot be changed.');
  const raw: Record<string, unknown> = { fullName: now.full_name, phone: now.phone, email: now.email, source: now.source, summary: now.summary }, isCore = Object.hasOwn(raw, name);
  let details: Record<string, unknown> = {}, custom: Record<string, unknown> | null = null;
  if (isCore) raw[name] = value;
  else if (name.startsWith('f_')) {
    const field = (await listOwnFields(ctx)).find(f => !f.archived && ownFieldName(f.key) === name); if (!field) return fail('That field is no longer on the lead form. Refresh the page.');
    const v = readOwnValues({ ownFieldsPresent: '1', [name]: value }, [field]); if (!v.ok) return v; custom = v.value;
  } else {
    const v = validateLeadDetails(name === 'emailOptOut' ? { emailOptOutPresent: '1', emailOptOut: value } : { [name]: value }); if (!v.ok) return v;
    if (!Object.keys(v.value).length) return fail('That field cannot be changed here.'); details = v.value;
  }
  const core = validateLead(raw); if (!core.ok) return core;
  const { error } = await ctx.db.rpc('crm_save_lead', { p_org: ctx.organizationId, p_lead: leadId, p_core: core.value, p_details: details, p_custom: custom, p_follow_up: null, p_utm: null });
  if (!error) return { ok: true, value: null };
  if (error.code !== 'PGRST202') return dbError(error);
  return isCore ? updateLead(ctx, leadId, raw) : fail('This needs the latest database update (0061).');
}
export async function cloneLead(ctx: CrmContext, leadId: string): Promise<Result<{ id: string }>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  const { data, error } = await ctx.db.rpc('crm_clone_lead', { p_org: ctx.organizationId, p_lead: leadId });
  return error ? dbError(error) : { ok: true, value: { id: data as string } };
}
export async function deleteLead(ctx: CrmContext, leadId: string): Promise<Result<null>> {
  return isUuid(leadId) ? call(ctx, 'crm_delete_lead', { p_lead: leadId }) : fail(NOT_FOUND);
}
const CALL_OUTCOMES = ['answered', 'no_answer', 'voicemail', 'busy', 'wrong_number', 'meeting_booked'];
export async function logLeadCall(ctx: CrmContext, leadId: string, raw: Record<string, unknown>): Promise<Result<null>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  // the database keeps calls for people who are not leads too, so whether this lead is visible is checked here
  const { data: seen } = await ctx.db.from('crm_lead_list').select('id').eq('organization_id', ctx.organizationId).eq('id', leadId).maybeSingle(); if (!seen) return fail(NOT_FOUND);
  const phone = normalizePhone(raw.phone), minutes = Number(raw.minutes || 0), notes = typeof raw.notes === 'string' ? raw.notes.trim() : '';
  if (!/^\+?[0-9]{7,15}$/.test(phone)) return fail('Enter the phone number (7 to 15 digits, optional leading +).');
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) return fail('Enter how many minutes the call took.');
  if (notes.length > 1000) return fail('Call notes must be at most 1000 characters.');
  if (!CALL_OUTCOMES.includes(String(raw.outcome)) || !['outbound', 'inbound'].includes(String(raw.direction))) return fail('Choose how the call went.');
  return call(ctx, 'call_log_create', { p_phone: phone, p_direction: raw.direction, p_outcome: raw.outcome, p_duration_sec: Math.round(minutes * 60), p_notes: notes || null, p_lead_id: leadId });
}
export async function setStage(ctx: CrmContext, leadId: string, stage: unknown): Promise<Result<null>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  if (typeof stage !== 'string' || !ctx.stages.includes(stage)) return fail('Choose a stage from the pipeline.');
  return call(ctx, 'crm_set_stage', { p_lead: leadId, p_stage: stage });
}
/** Replaces the lead's tags. The database trims, de-duplicates and limits them, and checks the caller may change the lead. */
export async function setTags(ctx: CrmContext, leadId: string, tags: unknown): Promise<Result<null>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  const list = (Array.isArray(tags) ? tags : typeof tags === 'string' ? tags.split(',') : []).filter((t): t is string => typeof t === 'string').map(t => t.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (list.length > 10) return fail('A lead can have at most 10 tags.'); if (list.some(t => t.length > 30)) return fail('A tag can be at most 30 characters.');
  return call(ctx, 'crm_set_tags', { p_lead: leadId, p_tags: [...new Set(list)] });
}
export async function assignLead(ctx: CrmContext, leadId: string, assigneeId: string | null): Promise<Result<null>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  if (assigneeId !== null && !isUuid(assigneeId)) return fail('Choose a valid assignee.');
  return call(ctx, 'crm_assign_lead', { p_lead: leadId, p_assignee: assigneeId });
}
export async function addNote(ctx: CrmContext, leadId: string, body: unknown): Promise<Result<null>> {
  if (!isUuid(leadId)) return fail(NOT_FOUND);
  const v = validateNote(body); if (!v.ok) return v;
  return call(ctx, 'crm_add_note', { p_lead: leadId, p_body: v.value });
}
export async function createTask(ctx: CrmContext, raw: Record<string, unknown>): Promise<Result<{ id: string }>> {
  const v = validateTask(raw); if (!v.ok) return v;
  const t: TaskInput = v.value;
  const { data, error } = await ctx.db.rpc('crm_create_task', { p_org: ctx.organizationId, p_lead: t.leadId, p_title: t.title, p_owner: t.ownerId, p_due: t.dueDate });
  return error ? dbError(error) : { ok: true, value: { id: data as string } };
}
export async function completeTask(ctx: CrmContext, taskId: string, outcome: unknown): Promise<Result<null>> {
  if (!isUuid(taskId)) return fail('Task not found.');
  const v = validateOutcome(outcome); if (!v.ok) return v;
  return call(ctx, 'crm_complete_task', { p_task: taskId, p_outcome: v.value });
}
export async function addMember(ctx: CrmContext, email: unknown, role: unknown): Promise<Result<null>> {
  if (typeof email !== 'string' || typeof role !== 'string') return fail('Enter an email address and choose a role.');
  return call(ctx, 'crm_add_member', { p_email: email.trim().toLowerCase(), p_role: role });
}
export async function setMemberRole(ctx: CrmContext, userId: string, role: unknown): Promise<Result<null>> {
  if (!isUuid(userId) || typeof role !== 'string') return fail('Team member not found.');
  return call(ctx, 'crm_set_member_role', { p_user: userId, p_role: role });
}
