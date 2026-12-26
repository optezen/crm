// Read helpers for the operations screens. Every read runs as the signed-in user, so row level security decides what comes back (financial tables: managers+ only).
import type { SupabaseClient } from '@supabase/supabase-js';

type Db = SupabaseClient;
const must = <T>(r: { data: T | null; error: { message: string } | null }, fallback: T): T => (r.error ? fallback : r.data ?? fallback);

export type Member = { id: string; email: string; role: string };
export async function members(db: Db, org: string): Promise<Member[]> {
  const { data } = await db.rpc('team_list_members', { p_org: org });
  return ((data as { user_id: string; email: string; role: string }[] | null) ?? []).map(m => ({ id: m.user_id, email: m.email, role: m.role }));
}

export const appointmentTypes = async (db: Db, org: string) => must(await db.from('appointment_types').select('id, name, duration_minutes, active').eq('organization_id', org).order('name'), []) as { id: string; name: string; duration_minutes: number; active: boolean }[];
export const staffHours = async (db: Db, org: string) => must(await db.from('staff_hours').select('user_id, weekday, start_minute, end_minute').eq('organization_id', org).order('weekday').order('start_minute'), []) as { user_id: string; weekday: number; start_minute: number; end_minute: number }[];
export const timeOff = async (db: Db, org: string) => must(await db.from('staff_time_off').select('id, user_id, starts_at, ends_at, reason').eq('organization_id', org).gte('ends_at', new Date().toISOString()).order('starts_at').limit(100), []) as { id: string; user_id: string; starts_at: string; ends_at: string; reason: string | null }[];
export type AppointmentRow = { id: string; type_id: string; staff_id: string | null; contact_id: string | null; lead_id: string | null; starts_at: string; ends_at: string; status: string; notes: string | null; custom: Record<string, unknown>; cancel_reason: string | null; reschedule_count: number; created_by: string };
export async function appointmentsBetween(db: Db, org: string, from: string, to: string, staff?: string) {
  let q = db.from('appointments').select('id, type_id, staff_id, contact_id, lead_id, starts_at, ends_at, status, notes, custom, cancel_reason, reschedule_count, created_by').eq('organization_id', org).gte('starts_at', from).lt('starts_at', to).order('starts_at').limit(500);
  if (staff) q = q.eq('staff_id', staff);
  return must(await q, []) as AppointmentRow[];
}
export const appointment = async (db: Db, org: string, id: string) => (await db.from('appointments').select('id, type_id, staff_id, contact_id, lead_id, starts_at, ends_at, status, notes, custom, cancel_reason, reschedule_count, created_by').eq('organization_id', org).eq('id', id).maybeSingle()).data as AppointmentRow | null;
export const appointmentLog = async (db: Db, org: string, id: string) => must(await db.from('appointment_log').select('action, from_status, to_status, from_start, to_start, actor_id, note, created_at').eq('organization_id', org).eq('appointment_id', id).order('seq'), []) as { action: string; from_status: string | null; to_status: string | null; from_start: string | null; to_start: string | null; actor_id: string | null; note: string | null; created_at: string }[];
export async function freeSlots(db: Db, org: string, staff: string, type: string, date: string): Promise<{ slot_start: string; slot_end: string }[]> {
  const { data } = await db.rpc('appointment_free_slots', { p_org: org, p_staff: staff, p_type: type, p_date: date }); return (data as { slot_start: string; slot_end: string }[] | null) ?? [];
}
export const contactNames = async (db: Db, ids: string[]) => ids.length ? new Map((must(await db.from('contacts').select('id, full_name').in('id', ids), []) as { id: string; full_name: string }[]).map(c => [c.id, c.full_name])) : new Map<string, string>();
export const recentLeads = async (db: Db, org: string) => must(await db.from('crm_lead_list').select('id, full_name').eq('organization_id', org).order('created_at', { ascending: false }).limit(50), []) as { id: string; full_name: string }[];

export const locations = async (db: Db, org: string) => must(await db.from('inventory_locations').select('id, name, active').eq('organization_id', org).order('name'), []) as { id: string; name: string; active: boolean }[];
export const suppliers = async (db: Db, org: string) => must(await db.from('suppliers').select('id, name, reference, active').eq('organization_id', org).order('name'), []) as { id: string; name: string; reference: string | null; active: boolean }[];
export const products = async (db: Db, org: string) => must(await db.from('inventory_on_hand').select('product_id, sku, name, unit, active, low_stock_threshold, on_hand, low_stock, price, tax_keys, track_stock').eq('organization_id', org).order('name'), []) as { product_id: string; sku: string; name: string; unit: string; active: boolean; low_stock_threshold: string | null; on_hand: string; low_stock: boolean; price: string | null; tax_keys: string[]; track_stock: boolean }[];
export const productFlags = async (db: Db, org: string) => new Map((must(await db.from('products').select('id, track_batches').eq('organization_id', org), []) as { id: string; track_batches: boolean }[]).map(p => [p.id, p.track_batches]));
export const stockLevels = async (db: Db, org: string) => must(await db.from('stock_levels').select('product_id, location_id, batch_id, quantity').eq('organization_id', org).neq('quantity', 0), []) as { product_id: string; location_id: string; batch_id: string | null; quantity: string }[];
export const productDetails = async (db: Db, org: string) => must(await db.from('products').select('id, sku, name, unit, track_batches, low_stock_threshold, active, custom').eq('organization_id', org).order('name'), []) as { id: string; sku: string; name: string; unit: string; track_batches: boolean; low_stock_threshold: string | null; active: boolean; custom: Record<string, unknown> }[];
export const batches = async (db: Db, org: string) => must(await db.from('stock_batches').select('id, product_id, lot_code, expiry_date').eq('organization_id', org), []) as { id: string; product_id: string; lot_code: string; expiry_date: string | null }[];
export const movements = async (db: Db, org: string, limit = 30) => must(await db.from('stock_movements').select('seq, product_id, location_id, batch_id, kind, quantity_delta, balance_after, purchase_reference, reason, created_at').eq('organization_id', org).order('seq', { ascending: false }).limit(limit), []) as { seq: number; product_id: string; location_id: string; batch_id: string | null; kind: string; quantity_delta: string; balance_after: string; purchase_reference: string | null; reason: string | null; created_at: string }[];

export type InvoiceBalance = { invoice_id: string; number: string | null; status: string; currency: string; total: string; due_date: string | null; contact_id: string | null; paid: string; refunded: string; credited: string; balance_due: string; payment_state: string; overdue: boolean };
export const invoiceBalances = async (db: Db, org: string, limit = 100) => must(await db.from('invoice_balances').select('invoice_id, number, status, currency, total, due_date, contact_id, paid, refunded, credited, balance_due, payment_state, overdue').eq('organization_id', org).limit(limit), []) as InvoiceBalance[];
export async function invoiceDetail(db: Db, org: string, id: string) {
  const [inv, snap, lines, pays, cns, ledger, bal] = await Promise.all([
    db.from('invoices').select('id, status, number, contact_id, lead_id, currency, issue_date, due_date, notes, subtotal, discount_total, tax_total, total').eq('organization_id', org).eq('id', id).maybeSingle(),
    db.rpc('invoice_snapshot', { p_org: org, p_id: id }), // the frozen snapshot, with customer phone/email removed unless the role may see invoice contact details
    db.from('invoice_lines').select('position, product_id, description, quantity, unit_price, discount_type, discount_value, tax_keys, gross, discount, net, tax, line_total').eq('invoice_id', id).order('position'),
    db.from('invoice_payments').select('id, kind, amount, method, reference, note, source, received_at').eq('invoice_id', id).order('seq'),
    db.from('credit_notes').select('number, amount, net_amount, tax_amount, reason, issued_at').eq('invoice_id', id).order('seq'),
    db.from('invoice_ledger').select('kind, amount, created_at').eq('invoice_id', id).order('seq'),
    db.from('invoice_balances').select('balance_due, payment_state, paid, refunded, credited, overdue').eq('invoice_id', id).maybeSingle(),
  ]);
  return { invoice: inv.data ? ({ ...(inv.data as Record<string, unknown>), snapshot: snap.error ? null : snap.data }) as Record<string, unknown> : null, lines: (lines.data ?? []) as Record<string, unknown>[], payments: (pays.data ?? []) as Record<string, unknown>[], creditNotes: (cns.data ?? []) as Record<string, unknown>[], ledger: (ledger.data ?? []) as Record<string, unknown>[], balance: bal.data as Record<string, string | boolean> | null };
}

/** Reads every row, a thousand at a time, up to ten thousand. `order` must be unique so pages never overlap. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = []; for (let i = 0; i < 10; i++) { const { data, error } = await page(i * 1000, i * 1000 + 999); if (error || !Array.isArray(data)) break; rows.push(...(data as T[])); if (data.length < 1000) break; }
  return rows;
}
/** Every bill's balance, newest first; drafts have no number and come first. */
export const allBalances = (db: Db, org: string) => allRows<InvoiceBalance>((a, b) => db.from('invoice_balances').select('invoice_id, number, status, currency, total, due_date, contact_id, paid, refunded, credited, balance_due, payment_state, overdue').eq('organization_id', org).order('number', { ascending: false, nullsFirst: true }).order('invoice_id').range(a, b));
export const issuedSince = (db: Db, org: string, day: string) => allRows<{ id: string; currency: string; total: string; issue_date: string | null }>((a, b) => db.from('invoices').select('id, currency, total, issue_date').eq('organization_id', org).eq('status', 'issued').gte('issue_date', day).order('id').range(a, b));
export const paymentsSince = (db: Db, org: string, day: string) => allRows<{ invoice_id: string; kind: string; amount: string; received_at: string }>((a, b) => db.from('invoice_payments').select('invoice_id, kind, amount, received_at').eq('organization_id', org).gte('received_at', `${day}T00:00:00Z`).order('seq').range(a, b));
export const movesSince = (db: Db, org: string, day: string, product?: string) => allRows<{ product_id: string; kind: string; quantity_delta: string; created_at: string }>((a, b) => { const q = db.from('stock_movements').select('product_id, kind, quantity_delta, created_at').eq('organization_id', org).gte('created_at', `${day}T00:00:00Z`); return (product ? q.eq('product_id', product) : q).order('seq').range(a, b); });
export const billedLinesSince = (db: Db, org: string, day: string) => allRows<{ invoice_id: string; product_id: string | null; description: string; quantity: string }>((a, b) => db.from('invoice_lines').select('invoice_id, product_id, description, quantity, invoices!inner(issue_date, status)').eq('organization_id', org).eq('invoices.status', 'issued').gte('invoices.issue_date', day).not('product_id', 'is', null).order('invoice_id').order('position').range(a, b));
export const movementsOf = async (db: Db, org: string, product: string, limit = 40) => must(await db.from('stock_movements').select('seq, location_id, kind, quantity_delta, balance_after, purchase_reference, reason, created_at').eq('organization_id', org).eq('product_id', product).order('seq', { ascending: false }).limit(limit), []) as { seq: number; location_id: string; kind: string; quantity_delta: string; balance_after: string; purchase_reference: string | null; reason: string | null; created_at: string }[];
