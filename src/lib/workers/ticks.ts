// The three worker ticks as plain functions of a Supabase-like client. Shared by the Node workers (worker/*.mjs) and the Cloudflare Cron handler
// (cloudflare/worker.ts), so both run exactly the same logic. Each returns { busy, stats } for src/lib/workers/loop.ts.
import type { TickResult } from './loop.ts';
import { integrationTick } from '../integrations/worker.ts';
import type { Key } from '../integrations/crypto.ts';

type RpcErr = { message: string; code?: string } | null;
export type TickDb = {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: RpcErr }>;
  from: (table: string) => { select: (cols: string) => { eq: (col: string, v: string) => { maybeSingle: () => PromiseLike<{ data: { ciphertext?: string } | null }> } } };
};
const fail = (error: NonNullable<RpcErr>) => Object.assign(new Error(error.message), { code: error.code });

export async function automationTick(db: TickDb, batch = 20): Promise<TickResult> {
  const { data, error } = await db.rpc('automation_tick', { p_dispatch: 500, p_runs: batch }); if (error) throw fail(error);
  const d = data as { dispatched: number; runs: Record<string, number> };
  return { busy: d.dispatched > 0 || Object.keys(d.runs).length > 0, stats: { dispatched: d.dispatched, runs: Object.values(d.runs).reduce((a, b) => a + b, 0) } };
}

export async function maintenanceTick(db: TickDb): Promise<TickResult> {
  const { data, error } = await db.rpc('maintenance_tick'); if (error) throw fail(error);
  const d = data as { overdue_notifications?: number; reminders?: { staff_sent?: number; customer_queued?: number; skipped?: number }; uncertain_messages?: number };
  const n = (d.overdue_notifications ?? 0) + (d.reminders?.staff_sent ?? 0) + (d.reminders?.customer_queued ?? 0) + (d.uncertain_messages ?? 0);
  return { busy: false, stats: { overdue_notifications: d.overdue_notifications ?? 0, reminders_staff: d.reminders?.staff_sent ?? 0, reminders_customer_queued: d.reminders?.customer_queued ?? 0, reminders_skipped: d.reminders?.skipped ?? 0, uncertain_messages: d.uncertain_messages ?? 0, work_items: n } };
}

export async function integrationsTick(db: TickDb, key: Key, fetchImpl: typeof fetch = fetch): Promise<TickResult> {
  const r = await integrationTick({ key, rpc: (fn, args) => db.rpc(fn, args), fetch: (u, init) => fetchImpl(u, { ...init, signal: AbortSignal.timeout(15000) }),
    credentials: async id => (await db.from('integration_credentials').select('ciphertext').eq('connection_id', id).maybeSingle()).data?.ciphertext ?? null });
  return { busy: r.busy, stats: { statuses: r.statuses, lead_events: r.leads.claimed, leads_created: r.leads.created, messages_sent: r.messages.sent, messages_failed: r.messages.failed, payments_applied: r.payments.applied, payments_held: r.payments.held } };
}

// Remove R2 objects of deleted files (and of uploads never confirmed), then forget the rows. `removeKeys` is the R2 binding's delete
// (it takes up to 1000 keys and ignores missing ones), so a retry after a crash between the two steps is harmless.
export async function filesPurgeTick(db: TickDb, removeKeys: (keys: string[]) => Promise<unknown>, batch = 200): Promise<TickResult> {
  const claim = await db.rpc('files_purge_claim', { p_limit: batch }); if (claim.error) throw fail(claim.error);
  const rows = (claim.data ?? []) as { id: string; object_key: string }[];
  if (rows.length === 0) return { busy: false, stats: { purged: 0 } };
  await removeKeys(rows.map(r => r.object_key));
  const done = await db.rpc('files_purge_done', { p_ids: rows.map(r => r.id) }); if (done.error) throw fail(done.error);
  return { busy: rows.length >= batch, stats: { purged: Number(done.data) || 0 } };
}
