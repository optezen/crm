// The list you came from, kept in this browser tab so a lead or a contact can step through the same records in the same order. Only ids and the list's own address are kept.
export type TrailModule = 'leads' | 'contacts';
const key = (m: TrailModule) => `${m}-trail`;
export type RecordTrail = { href: string; ids: string[] };

export function parseTrail(raw: string | null): RecordTrail | null {
  try {
    const t = JSON.parse(raw ?? 'null') as Partial<RecordTrail> | null;
    return t && typeof t.href === 'string' && /^\/(?![/\\])/.test(t.href) && Array.isArray(t.ids) && t.ids.every(x => typeof x === 'string') ? { href: t.href, ids: t.ids } : null;
  } catch { return null; }
}
/** The records on either side of this one, or null when it is not in that list. */
export function trailAround(t: RecordTrail | null, id: string): { back: string; prevId: string | null; nextId: string | null } | null {
  const at = t ? t.ids.indexOf(id) : -1; if (!t || at < 0) return null;
  return { back: t.href, prevId: t.ids[at - 1] ?? null, nextId: t.ids[at + 1] ?? null };
}
export const saveTrail = (m: TrailModule, t: RecordTrail) => { try { sessionStorage.setItem(key(m), JSON.stringify(t)); } catch {} };
export const readTrail = (m: TrailModule) => { try { return parseTrail(sessionStorage.getItem(key(m))); } catch { return null; } };
