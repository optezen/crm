// The lead list you came from, kept in this browser tab so a lead can step through the same leads in the same order. Only ids and the list's own address are kept.
const KEY = 'lead-trail';
export type LeadTrail = { href: string; ids: string[] };

export function parseLeadTrail(raw: string | null): LeadTrail | null {
  try {
    const t = JSON.parse(raw ?? 'null') as Partial<LeadTrail> | null;
    return t && typeof t.href === 'string' && /^\/(?![/\\])/.test(t.href) && Array.isArray(t.ids) && t.ids.every(x => typeof x === 'string') ? { href: t.href, ids: t.ids } : null;
  } catch { return null; }
}
/** The leads on either side of this one, or null when it is not in that list. */
export function trailAround(t: LeadTrail | null, id: string): { back: string; prevId: string | null; nextId: string | null } | null {
  const at = t ? t.ids.indexOf(id) : -1; if (!t || at < 0) return null;
  return { back: t.href, prevId: t.ids[at - 1] ?? null, nextId: t.ids[at + 1] ?? null };
}
export const saveLeadTrail = (t: LeadTrail) => { try { sessionStorage.setItem(KEY, JSON.stringify(t)); } catch {} };
export const readLeadTrail = () => { try { return parseLeadTrail(sessionStorage.getItem(KEY)); } catch { return null; } };
