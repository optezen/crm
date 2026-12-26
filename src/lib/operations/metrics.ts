// The numbers behind the billing and stock screens. Pure functions over rows already read under the caller's own access, so they are easy to test
// and never decide who may see what. Money is added up in one currency only; other currencies are counted, never converted or mixed in.

export type BalanceRow = { invoice_id: string; status: string; currency: string; total: string; due_date: string | null; contact_id: string | null; balance_due: string; overdue: boolean };
export type IssuedRow = { id: string; currency: string; total: string; issue_date: string | null };
export type PaymentRow = { invoice_id: string; kind: string; amount: string; received_at: string };
export type MoveRow = { product_id: string; kind: string; quantity_delta: string; balance_after?: string; created_at: string };
export type LineRow = { invoice_id: string; product_id: string | null; description: string; quantity: string };

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r2 = (v: number) => Math.round(v * 100) / 100;
const DAY = 86_400_000;

/** The calendar day (YYYY-MM-DD) of a moment, on the business's own clock. */
export function dayKey(at: string | Date, timeZone: string): string {
  const d = typeof at === 'string' ? new Date(at) : at;
  try { return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch { return d.toISOString().slice(0, 10); }
}
export const addDays = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const addMonths = (month: string, by: number) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); };
export const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });
export const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Percentage change, or null when there is nothing to compare with (a jump from zero has no percentage). */
export const change = (now: number, before: number): number | null => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

export type BillingMetrics = {
  currency: string; otherCurrencies: number;
  toCollect: number; unpaid: number; overdue: number; late: number;
  collected: number; collectedChange: number | null; billed: number; billedChange: number | null;
  months: { key: string; label: string; billed: number; collected: number }[];
  ageing: { label: string; amount: number; bills: number }[];
  owing: { contactId: string | null; amount: number; bills: number; oldest: number }[];
};

export function billingMetrics(input: { balances: BalanceRow[]; issued: IssuedRow[]; payments: PaymentRow[]; currency: string; timeZone: string; now: Date; months?: number }): BillingMetrics {
  const { balances, issued, payments, currency, timeZone, now } = input, today = dayKey(now, timeZone), month = today.slice(0, 7), dom = Number(today.slice(8));
  const open = balances.filter(b => b.status === 'issued' && b.currency === currency && n(b.balance_due) > 0);
  const curOf = new Map(balances.map(b => [b.invoice_id, b.currency] as const)); for (const i of issued) curOf.set(i.id, i.currency);
  const keys = Array.from({ length: input.months ?? 6 }, (_, i) => addMonths(month, i - (input.months ?? 6) + 1));
  const months = keys.map(key => ({ key, label: monthLabel(key), billed: 0, collected: 0 })), at = new Map(months.map(m => [m.key, m] as const));
  const last = addMonths(month, -1); let billedBefore = 0, collectedBefore = 0;
  for (const i of issued) {
    if (i.currency !== currency || !i.issue_date) continue;
    const m = at.get(i.issue_date.slice(0, 7)); if (m) m.billed += n(i.total);
    if (i.issue_date.slice(0, 7) === last && Number(i.issue_date.slice(8, 10)) <= dom) billedBefore += n(i.total);
  }
  for (const p of payments) {
    if (curOf.get(p.invoice_id) !== currency) continue;
    const day = dayKey(p.received_at, timeZone), amount = p.kind === 'refund' ? -n(p.amount) : n(p.amount), m = at.get(day.slice(0, 7)); if (m) m.collected += amount;
    if (day.slice(0, 7) === last && Number(day.slice(8)) <= dom) collectedBefore += amount;
  }
  for (const m of months) { m.billed = r2(m.billed); m.collected = r2(m.collected); }
  const ageing = [['Not due yet', -Infinity, 0], ['1-30 days late', 1, 30], ['31-60 days late', 31, 60], ['Over 60 days late', 61, Infinity]].map(([label, lo, hi]) => ({ label: String(label), lo: Number(lo), hi: Number(hi), amount: 0, bills: 0 }));
  const who = new Map<string, { contactId: string | null; amount: number; bills: number; oldest: number }>();
  for (const b of open) {
    const lateBy = b.due_date ? Math.max(0, daysBetween(b.due_date, today)) : 0, due = n(b.balance_due), slot = ageing.find(a => lateBy >= a.lo && lateBy <= a.hi)!; slot.amount += due; slot.bills++;
    const k = b.contact_id ?? '', w = who.get(k) ?? { contactId: b.contact_id, amount: 0, bills: 0, oldest: 0 }; w.amount += due; w.bills++; w.oldest = Math.max(w.oldest, lateBy); who.set(k, w);
  }
  const thisMonth = months[months.length - 1], late = ageing.slice(1);
  return {
    currency, otherCurrencies: balances.filter(b => b.status === 'issued' && b.currency !== currency).length,
    toCollect: r2(open.reduce((s, b) => s + n(b.balance_due), 0)), unpaid: open.length, overdue: r2(late.reduce((s, a) => s + a.amount, 0)), late: late.reduce((s, a) => s + a.bills, 0),
    collected: thisMonth.collected, collectedChange: change(thisMonth.collected, collectedBefore), billed: thisMonth.billed, billedChange: change(thisMonth.billed, billedBefore),
    months, ageing: ageing.map(({ label, amount, bills }) => ({ label, amount: r2(amount), bills })), owing: [...who.values()].map(w => ({ ...w, amount: r2(w.amount) })).sort((a, b) => b.amount - a.amount).slice(0, 5),
  };
}

const TRANSFER = new Set(['transfer_in', 'transfer_out']);
/** Stock in and out for each of the last `days` days. Moving stock between own places changes nothing overall, so transfers are left out. */
export function stockFlow(moves: MoveRow[], timeZone: string, now: Date, days = 14): { key: string; label: string; in: number; out: number }[] {
  const today = dayKey(now, timeZone), list = Array.from({ length: days }, (_, i) => { const key = addDays(today, i - days + 1); return { key, label: dayLabel(key), in: 0, out: 0 }; }), at = new Map(list.map(d => [d.key, d] as const));
  for (const m of moves) { const d = at.get(dayKey(m.created_at, timeZone)); if (!d || TRANSFER.has(m.kind)) continue; const q = n(m.quantity_delta); if (q > 0) d.in += q; else d.out -= q; }
  return list.map(d => ({ ...d, in: r2(d.in), out: r2(d.out) }));
}

/** What everything on the shelf would sell for. Items with no price are counted, so the screen can say the figure leaves them out. */
export function stockValue(items: { active: boolean; track_stock: boolean; on_hand: string; price: string | null }[]) {
  let value = 0, unpriced = 0; for (const p of items) { if (!p.active || !p.track_stock || n(p.on_hand) <= 0) continue; if (p.price == null) unpriced++; else value += n(p.on_hand) * n(p.price); }
  return { value: r2(value), unpriced };
}

/** The items billed most in the last `days` days, against the same number of days before that. */
export function topSellers(lines: LineRow[], issued: { id: string; issue_date: string | null }[], timeZone: string, now: Date, days = 30, take = 5) {
  const today = dayKey(now, timeZone), from = addDays(today, 1 - days), before = addDays(from, -days), when = new Map(issued.map(i => [i.id, i.issue_date?.slice(0, 10) ?? ''] as const)), sum = new Map<string, { sold: number; prior: number }>();
  for (const l of lines) { const d = when.get(l.invoice_id); if (!l.product_id || !d || d < before || d > today) continue; const s = sum.get(l.product_id) ?? { sold: 0, prior: 0 }; if (d >= from) s.sold += n(l.quantity); else s.prior += n(l.quantity); sum.set(l.product_id, s); }
  return [...sum].map(([productId, s]) => ({ productId, sold: r2(s.sold), change: change(s.sold, s.prior) })).filter(s => s.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, take);
}

/** One item over the last `days` days: what was left at the end of each day, how much came in and went out, and how long it lasts at that pace. */
export function itemTrend(moves: MoveRow[], onHand: number, timeZone: string, now: Date, days = 30) {
  const today = dayKey(now, timeZone), delta = new Map<string, number>(); let came = 0, went = 0; const from = addDays(today, 1 - days);
  for (const m of moves) { const d = dayKey(m.created_at, timeZone), q = n(m.quantity_delta); delta.set(d, (delta.get(d) ?? 0) + q); if (d < from || TRANSFER.has(m.kind)) continue; if (q > 0) came += q; else went -= q; }
  const points: { key: string; label: string; left: number }[] = []; let left = onHand;
  for (let i = 0; i < days; i++) { const key = addDays(today, -i); points.unshift({ key, label: dayLabel(key), left: r2(left) }); left -= delta.get(key) ?? 0; }
  return { points, came: r2(came), went: r2(went), daysLeft: went > 0 && onHand > 0 ? Math.floor(onHand / (went / days)) : null };
}

/** A round axis top just above the highest value, and the ticks under it. */
export function axis(max: number, steps = 4): number[] {
  if (!(max > 0)) return [0, 1]; const raw = max / steps, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw - 1e-9) ?? 10 * p;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => r2(i * step));
}
/** Short money for axes and bar labels: ₹12.5K, ₹3.2L, ₹1.1Cr. */
export function shortMoney(v: number, currency: string): string {
  try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(v); } catch { return `${currency} ${Math.round(v)}`; }
}
