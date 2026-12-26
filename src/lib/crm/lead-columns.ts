export const LEAD_OPTIONAL_COLUMNS = [
  ['email', 'Email'],
  ['source', 'Lead source'],
  ['owner', 'Lead owner'],
  ['tags', 'Tags'],
  ['calls', 'Calls made'],
  ['lastCall', 'Last call'],
  ['campaign', 'Campaign'],
  ['ad', 'Ad'],
  ['created', 'Added'],
  ['notes', 'Notes'],
  ['updated', 'Last changed'],
  ['company', 'Company'],
  ['rating', 'Rating'],
  ['mobile', 'Mobile'],
  ['industry', 'Industry'],
  ['city', 'City'],
] as const;

export const DEFAULT_LEAD_COLUMNS = ['email', 'source', 'owner', 'tags', 'created'] as const;

const validColumns = new Set<string>(LEAD_OPTIONAL_COLUMNS.map(([key]) => key));

export function parseLeadColumnPreferences(raw: unknown): string[] {
  if (typeof raw !== 'string') return [...DEFAULT_LEAD_COLUMNS];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return [...DEFAULT_LEAD_COLUMNS]; }
  if (!Array.isArray(parsed)) return [...DEFAULT_LEAD_COLUMNS];
  if (parsed.length === 0) return [];
  const unique = new Set<string>();
  for (const item of parsed) if (typeof item === 'string' && validColumns.has(item)) unique.add(item);
  return unique.size ? [...unique] : [...DEFAULT_LEAD_COLUMNS];
}
