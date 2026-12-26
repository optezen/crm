import { dayBoundary, isUuid } from './validate.ts';
// The contact list's address: which view, which filters and which order. The page, its links and the CSV export all read it here, so they always agree.
export const CONTACT_PAGE_SIZE = 50;
export const CONTACT_VIEWS = ['mine', 'deals', 'paid', 'recent'] as const;
export type ContactListParams = { view: string; q: string; owner: string; account: string; tag: string; source: string; phone: string; email: string; from: string; to: string; sort: 'name' | 'created'; dir: 'asc' | 'desc'; page: number };
type Search = Record<string, string | string[] | undefined>;

export function parseContactParams(sp: Search): ContactListParams {
  const one = (k: string) => { const v = sp[k]; return ((Array.isArray(v) ? v[0] : v) ?? '').trim(); };
  const clean = (s: string) => s.replace(/[%_,()"\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); // safe inside a PostgREST or()/ilike filter
  const pick = (k: string, ok: readonly string[]) => (ok.includes(one(k)) ? one(k) : '');
  const id = (k: string, also: string[] = []) => (also.includes(one(k)) || isUuid(one(k)) ? one(k) : '');
  const date = (k: string) => { const d = one(k); return /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d ? d : ''; };
  const page = Number.parseInt(one('page'), 10);
  return { view: pick('view', CONTACT_VIEWS) || 'all', q: clean(one('q')), owner: id('owner', ['none']), account: id('account'), tag: one('tag').slice(0, 30), source: clean(one('source')),
    phone: pick('phone', ['present', 'missing']), email: pick('email', ['present', 'missing']), from: date('from'), to: date('to'),
    sort: one('sort') === 'name' ? 'name' : 'created', dir: one('dir') === 'asc' ? 'asc' : 'desc', page: page >= 1 && page <= 10000 ? page : 1 };
}

/** The query string for these settings with some changed. What is already the default is left out. */
export function contactQuery(p: ContactListParams, change: Partial<Record<keyof ContactListParams, string | number | null>> = {}): string {
  const all = { ...p, ...change }, u = new URLSearchParams(), usual: Record<string, string> = { view: 'all', sort: 'created', dir: 'desc', page: '1' };
  for (const k of ['view', 'q', 'owner', 'account', 'tag', 'source', 'phone', 'email', 'from', 'to', 'sort', 'dir', 'page'] as const) { const v = String(all[k] ?? ''); if (v && v !== usual[k]) u.set(k, v); }
  return u.toString();
}
export const contactHref = (p: ContactListParams, change?: Parameters<typeof contactQuery>[1]) => { const s = contactQuery(p, change); return s ? `/work/contacts?${s}` : '/work/contacts'; };
/** Every filter off; the search, view and order stay. */
export const NO_CONTACT_FILTERS = { owner: null, account: null, tag: null, source: null, phone: null, email: null, from: null, to: null, page: null } as const;
export const contactFilterCount = (p: ContactListParams) => [p.owner, p.account, p.tag, p.source, p.phone, p.email, p.from || p.to].filter(Boolean).length;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the query builder's own type changes with every call
export function filterContacts<Q extends Record<string, any>>(query: Q, p: ContactListParams, me: { userId: string; timeZone?: string }): Q {
  let q: any = query; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (p.view === 'mine') q = q.eq('owner_id', me.userId);
  if (p.view === 'deals') q = q.gt('deal_count', 0);
  if (p.view === 'paid') q = q.gt('won_amount', 0);
  if (p.view === 'recent') q = q.gte('created_at', new Date(Date.now() - 7 * 86400_000).toISOString());
  if (p.q) { const digits = p.q.replace(/[^0-9+]/g, ''); q = q.or([...['full_name', 'email', 'title', 'account_name'].map(c => `${c}.ilike.%${p.q}%`), ...(digits.length >= 3 ? [`phone.ilike.%${digits}%`] : [])].join(',')); }
  if (p.owner) q = p.owner === 'none' ? q.is('owner_id', null) : q.eq('owner_id', p.owner);
  if (p.account) q = q.eq('account_id', p.account);
  if (p.tag) q = q.contains('tags', [p.tag]);
  if (p.source) q = q.ilike('lead_source', `%${p.source}%`);
  for (const k of ['phone', 'email'] as const) if (p[k]) q = p[k] === 'present' ? q.not(k, 'is', null) : q.is(k, null);
  if (p.from) q = q.gte('created_at', dayBoundary(p.from, me.timeZone));
  if (p.to) q = q.lt('created_at', dayBoundary(p.to, me.timeZone, true));
  return q.order(p.sort === 'name' ? 'full_name' : 'created_at', { ascending: p.dir === 'asc' }).order('id');
}
