// A live preview of a bill's total while it is typed. It rounds exactly as billing_calc does in the database, which stays the only source of saved amounts.
export type TotalLine = { quantity: string; unit_price: string; discount_type: '' | 'percent' | 'amount'; discount_value: string; tax_keys: string[] };
const ZERO = BigInt(0), TWO = BigInt(2), HUNDRED = BigInt(100), E5 = BigInt(100_000), E6 = BigInt(1_000_000);
const scaled = (v: string, places: number) => { const m = /^(\d{1,14})(?:\.(\d*))?$/.exec(v.trim()); if (!m || (m[2] ?? '').length > places) return null; return BigInt(m[1] + (m[2] ?? '').padEnd(places, '0')); };
const roundDiv = (n: bigint, d: bigint) => (n * TWO + d) / (d * TWO); // half up; every value here is zero or more
const show = (paise: bigint) => `${paise / HUNDRED}.${String(paise % HUNDRED).padStart(2, '0')}`;

/** Null when a line cannot be worked out yet, so the screen shows no total instead of a wrong one. */
export function billTotal(lines: TotalLine[], taxes: { key: string; rate: string | number }[]): { subtotal: string; discount: string; tax: string; total: string } | null {
  let sub = ZERO, disc = ZERO, tax = ZERO;
  for (const l of lines) {
    const q = scaled(l.quantity, 3), p = scaled(l.unit_price, 4); if (q === null || p === null || q === ZERO) return null;
    const gross = roundDiv(q * p, E5); let off = ZERO;
    if (l.discount_type) {
      const v = scaled(l.discount_value, 4); if (v === null) return null;
      off = l.discount_type === 'percent' ? roundDiv(gross * v, E6) : roundDiv(v, HUNDRED);
      if (off > gross || (l.discount_type === 'percent' && v > E6)) return null;
    }
    for (const k of l.tax_keys) { const r = scaled(String(taxes.find(t => t.key === k)?.rate ?? ''), 4); if (r === null) return null; tax += roundDiv((gross - off) * r, E6); }
    sub += gross; disc += off;
  }
  return { subtotal: show(sub), discount: show(disc), tax: show(tax), total: show(sub - disc + tax) };
}
