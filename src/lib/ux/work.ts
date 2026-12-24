// The numbers and the two work lists on Home. Read as the signed-in user, so row-level security still decides whose to-dos, leads and phone numbers come back.
import type { SupabaseClient } from '@supabase/supabase-js';
import { dayBoundary } from '../crm/validate.ts';
import { LEAD_SOURCES, SOURCE_LABEL } from '../crm/types.ts';

export type WorkRow = { id: string; title: string; due: string; daysLate: number; leadId: string; person: string; phone: string | null; stage: string | null; ownerId: string };
export type WorkList = { total: number; rows: WorkRow[] };
export type Won = { amount: number; currency: string };
/** `null` means that part could not be read; the screen says so instead of showing a zero. */
export type HomeWork = { today: WorkList | null; late: WorkList | null; callsMade: number | null; won: { now: Won[]; before: Won[] } | null };

const SHOW = 10, PAGE = 1000;
/** First day of the month `date` is in, moved by `shift` months. */
export const monthStart = (date: string, shift = 0) => { const [y, m] = date.split('-').map(Number) as [number, number]; return new Date(Date.UTC(y, m - 1 + shift, 1)).toISOString().slice(0, 10); };
export const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000));

/** How many leads came from each place, biggest first. `null` when it could not be read. */
export async function leadSources(db: SupabaseClient, org: string): Promise<{ key: string; label: string; n: number }[] | null> {
  const all = await Promise.all(LEAD_SOURCES.map(s => db.from('leads').select('id', { count: 'exact', head: true }).eq('organization_id', org).eq('source', s)));
  if (all.some(r => r.error)) return null;
  return LEAD_SOURCES.map((key, i) => ({ key, label: SOURCE_LABEL[key], n: all[i]!.count ?? 0 })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
}

/** `userId` limits everything to one person; `null` is the whole team. */
export async function homeWork(db: SupabaseClient, org: string, userId: string | null, today: string, tz: string): Promise<HomeWork> {
  const list = (late: boolean) => {
    let q = db.from('tasks').select('id, title, due_date, lead_id, owner_id', { count: 'exact' }).eq('organization_id', org).eq('status', 'open');
    q = late ? q.lt('due_date', today) : q.eq('due_date', today); if (userId) q = q.eq('owner_id', userId);
    return q.order('due_date').order('created_at').limit(SHOW);
  };
  const calls = () => {
    let q = db.from('crm_calls').select('id', { count: 'exact', head: true }).eq('organization_id', org).gte('called_at', dayBoundary(today, tz)).lt('called_at', dayBoundary(today, tz, true));
    if (userId) q = q.eq('owner_id', userId); return q;
  };
  const wonDeals = async (): Promise<HomeWork['won']> => {
    const thisMonth = Date.parse(dayBoundary(monthStart(today), tz)), out = { now: [] as Won[], before: [] as Won[] };
    for (let from = 0; ; from += PAGE) {
      let q = db.from('deals').select('amount, currency, updated_at').eq('organization_id', org).eq('stage', 'Closed Won').gte('updated_at', dayBoundary(monthStart(today, -1), tz)); if (userId) q = q.eq('owner_id', userId);
      const { data, error } = await q.order('updated_at').order('id').range(from, from + PAGE - 1); if (error) return null;
      for (const d of data) out[Date.parse(d.updated_at) >= thisMonth ? 'now' : 'before'].push({ amount: Number(d.amount) || 0, currency: d.currency });
      if (data.length < PAGE) return out;
    }
  };
  const [due, late, made, won] = await Promise.all([list(false), list(true), calls(), wonDeals()]);
  const ids = [...new Set([...(due.data ?? []), ...(late.data ?? [])].map(t => t.lead_id as string))];
  const leads = ids.length ? (await db.from('crm_lead_list').select('id, full_name, stage, phone').eq('organization_id', org).in('id', ids)).data ?? [] : [];
  const byId = new Map(leads.map(l => [l.id as string, l]));
  const shape = (r: typeof due): WorkList | null => r.error ? null : { total: r.count ?? r.data.length, rows: r.data.map(t => { const l = byId.get(t.lead_id); return { id: t.id, title: t.title, due: t.due_date, daysLate: daysBetween(t.due_date, today), leadId: t.lead_id, person: l?.full_name ?? 'Lead', phone: l?.phone ?? null, stage: l?.stage ?? null, ownerId: t.owner_id }; }) };
  return { today: shape(due), late: shape(late), callsMade: made.error ? null : made.count ?? 0, won };
}
