// Pure Lead detail page layout model & normalizer shared by client customizer, server loader, and tests.

export const LEAD_SECTION_KEYS = [
  'related',
  'summary_card',
  'about',
  'ai',
  'calls',
  'consent',
  'next_action',
  'open_activities',
  'closed_activities',
  'notes',
  'timeline',
  'appointments',
  'deals',
] as const;

export type LeadSectionKey = (typeof LEAD_SECTION_KEYS)[number];

export const LEAD_SECTION_LABELS: Record<LeadSectionKey, string> = {
  related: 'Related list',
  about: 'Details',
  ai: 'AI next step',
  calls: 'Calls',
  consent: 'WhatsApp permission',
  next_action: 'Next action',
  open_activities: 'Open activities',
  closed_activities: 'Closed activities',
  notes: 'Notes',
  timeline: 'Recent timeline',
  summary_card: 'At a glance',
  appointments: 'Appointments',
  deals: 'Deals',
};

export const LEAD_FIELD_KEYS = [
  'stage',
  'phone',
  'email',
  'owner',
  'deal',
  'last_call',
  'campaign',
  'ad',
  'landing_page',
  'contact',
  'summary',
  'company',
  'title',
  'mobile',
  'secondary_email',
  'source',
  'website',
  'industry',
  'rating',
  'employees_count',
  'annual_revenue',
  'email_opt_out',
  'address',
  'added_by',
  'changed_by',
  'name',
  'tracking',
] as const;

export type LeadFieldKey = (typeof LEAD_FIELD_KEYS)[number];

export const LEAD_FIELD_LABELS: Record<LeadFieldKey, string> = {
  stage: 'Lead status',
  phone: 'Phone',
  email: 'Email',
  owner: 'Owner',
  deal: 'Deal',
  last_call: 'Last call',
  campaign: 'Campaign',
  ad: 'Ad',
  landing_page: 'Landing page',
  contact: 'Contact',
  summary: 'Description',
  company: 'Company',
  title: 'Job title',
  mobile: 'Mobile',
  secondary_email: 'Second email',
  source: 'Lead source',
  website: 'Website',
  industry: 'Industry',
  rating: 'Rating',
  employees_count: 'No. of employees',
  annual_revenue: 'Annual revenue',
  email_opt_out: 'Email opt out',
  address: 'Address',
  added_by: 'Added by',
  changed_by: 'Last changed by',
  name: 'Lead name',
  tracking: 'Other tracking',
};

export type LeadLayoutMode = 'classic' | 'balanced' | 'single';

export interface LeadPageLayout {
  mode: LeadLayoutMode;
  left: LeadSectionKey[];
  main: LeadSectionKey[];
  hidden: LeadSectionKey[];
  hiddenFields: LeadFieldKey[];
}

export const DEFAULT_LEAD_LAYOUT: LeadPageLayout = {
  mode: 'classic',
  left: ['related'],
  main: ['summary_card', 'next_action', 'about', 'notes', 'open_activities', 'closed_activities', 'appointments', 'deals', 'calls', 'ai', 'consent'],
  hidden: ['timeline'], // it has its own tab
  hiddenFields: [],
};

const VALID_SECTIONS = new Set<string>(LEAD_SECTION_KEYS);
const VALID_FIELDS = new Set<string>(LEAD_FIELD_KEYS);
const VALID_MODES = new Set<string>(['classic', 'balanced', 'single']);

/** Validates and normalizes any persisted or client-supplied LeadPageLayout so every known section appears exactly once. */
export function normalizeLeadLayout(raw: unknown): LeadPageLayout {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return structuredClone(DEFAULT_LEAD_LAYOUT);
  }
  const r = raw as Record<string, unknown>;
  const mode: LeadLayoutMode = typeof r.mode === 'string' && VALID_MODES.has(r.mode)
    ? (r.mode as LeadLayoutMode)
    : 'classic';

  const seen = new Set<LeadSectionKey>();
  const pick = (arr: unknown): LeadSectionKey[] => {
    if (!Array.isArray(arr)) return [];
    const out: LeadSectionKey[] = [];
    for (const v of arr) {
      if (typeof v === 'string' && VALID_SECTIONS.has(v)) {
        const k = v as LeadSectionKey;
        if (!seen.has(k)) {
          seen.add(k);
          out.push(k);
        }
      }
    }
    return out;
  };

  const left = pick(r.left);
  const main = pick(r.main);
  const hidden = pick(r.hidden);

  // Append any newly introduced or missing sections to their default column
  for (const k of DEFAULT_LEAD_LAYOUT.left) {
    if (!seen.has(k)) {
      seen.add(k);
      left.push(k);
    }
  }
  for (const k of DEFAULT_LEAD_LAYOUT.main) {
    if (!seen.has(k)) {
      seen.add(k);
      // the summary only makes sense above the rest
      if (k === 'summary_card') main.unshift(k); else main.push(k);
    }
  }

  for (const k of DEFAULT_LEAD_LAYOUT.hidden) {
    if (!seen.has(k)) {
      seen.add(k);
      hidden.push(k);
    }
  }

  const hiddenFields: LeadFieldKey[] = [];
  if (Array.isArray(r.hiddenFields)) {
    const fSeen = new Set<LeadFieldKey>();
    for (const v of r.hiddenFields) {
      if (typeof v === 'string' && VALID_FIELDS.has(v)) {
        const fk = v as LeadFieldKey;
        if (!fSeen.has(fk)) {
          fSeen.add(fk);
          hiddenFields.push(fk);
        }
      }
    }
  }

  return { mode, left, main, hidden, hiddenFields };
}
