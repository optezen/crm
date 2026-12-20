const whole = (amount: number, currency: string) => { try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount); } catch { return `${currency} ${Math.round(amount)}`; } };
export const money = whole;
/** Adds amounts up per currency. Different currencies are listed side by side, never combined into one misleading number. */
export function totalByCurrency<T extends { currency: string }>(rows: T[], amount: (row: T) => number, fallback = 'INR'): string {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.currency, (sums.get(r.currency) ?? 0) + amount(r));
  return sums.size === 0 ? whole(0, fallback) : [...sums].map(([c, v]) => whole(v, c)).join(', ');
}
/** 2026-11-21 as 21 Nov 2026, independent of the server locale. */
export const day = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set');
