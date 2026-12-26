// The extra details of a lead: the standard ones every business has, and the business's own fields. Pure: shared by the form, the lead page, the settings screen and tests.
// Mirrors migration 0061, which checks everything again.
import rawSets from '../../../config/lead-field-sets.json' with { type: 'json' };
import { fieldSlug, uniqueKey } from '../workspace/schema.ts';
import type { Result } from './types.ts';
import { normalizeEmail, normalizePhone } from './validate.ts';

export const LEAD_RATINGS = ['Hot', 'Warm', 'Cold', 'Acquired', 'Active', 'Market Failed', 'Project Cancelled', 'Shut Down'] as const;
export const LEAD_INDUSTRIES = ['Healthcare & Wellness', 'Technology & SaaS', 'Finance & Insurance', 'Real Estate', 'Education', 'Retail & E-commerce', 'Manufacturing', 'Consulting & Services', 'Hospitality & Travel', 'Media & Marketing', 'Other'] as const;
export type LeadDetails = { company: string | null; title: string | null; mobile: string | null; secondaryEmail: string | null; website: string | null; industry: string | null; employeesCount: number | null; annualRevenue: string | null; rating: string | null; emailOptOut: boolean;
  street: string | null; city: string | null; state: string | null; zipCode: string | null; country: string | null };

export const OWN_FIELD_KINDS = ['text', 'long_text', 'number', 'currency', 'date', 'datetime', 'yes_no', 'choice'] as const;
export type OwnFieldKind = (typeof OWN_FIELD_KINDS)[number];
export const OWN_FIELD_KIND_LABEL: Record<OwnFieldKind, string> = { text: 'Text', long_text: 'Long text', number: 'Number', currency: 'Money', date: 'Date', datetime: 'Date and time', yes_no: 'Checkbox', choice: 'Dropdown' };
export const LEAD_FORM_SECTIONS = [['lead', 'Lead information'], ['address', 'Address information'], ['description', 'Description information'], ['tracking', 'Tracking']] as const;
export type LeadFormSection = (typeof LEAD_FORM_SECTIONS)[number][0];
/** One of the business's own lead fields. `key` never changes; `archived` hides the field and keeps what was filled in. */
export type OwnField = { key: string; label: string; kind: OwnFieldKind; section: LeadFormSection; options?: string[]; required?: boolean; archived?: boolean; currency?: string };
export type OwnValues = Record<string, string | number | boolean>;
export const MAX_OWN_FIELDS = 100;

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const TEXTS = [['company', 150, 'Company'], ['title', 120, 'Title'], ['website', 300, 'Website'], ['industry', 100, 'Industry'], ['street', 250, 'Street'], ['city', 120, 'City'], ['state', 120, 'State'], ['zipCode', 30, 'Zip code'], ['country', 120, 'Country']] as const;

/** Checks the standard details. Only what the form sent is returned, so a field that was not on the page is never cleared. */
export function validateLeadDetails(raw: Record<string, unknown>): Result<Partial<LeadDetails>> {
  const out: Partial<LeadDetails> = {};
  for (const [key, max, label] of TEXTS) if (key in raw) { const v = str(raw[key]); if (v.length > max) return fail(`${label} must be at most ${max} characters.`); out[key] = v || null; }
  if ('mobile' in raw) { const v = normalizePhone(raw.mobile); if (v && !/^\+?[0-9]{7,15}$/.test(v)) return fail('Enter a valid mobile number (7 to 15 digits, optional leading +).'); out.mobile = v || null; }
  if ('secondaryEmail' in raw) { const v = normalizeEmail(raw.secondaryEmail); if (v && (v.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v))) return fail('Enter a valid second email address.'); out.secondaryEmail = v || null; }
  if ('employeesCount' in raw) { const v = str(raw.employeesCount).replace(/,/g, ''); if (v && (!/^\d{1,8}$/.test(v) || Number(v) > 10_000_000)) return fail('No. of employees must be a whole number up to 10,000,000.'); out.employeesCount = v ? Number(v) : null; }
  if ('annualRevenue' in raw) { const v = str(raw.annualRevenue).replace(/,/g, ''); if (v && !/^\d{1,12}(\.\d{1,2})?$/.test(v)) return fail('Annual revenue must be zero or more, with at most 2 decimals.'); out.annualRevenue = v || null; }
  if ('rating' in raw) { const v = str(raw.rating); if (v && !(LEAD_RATINGS as readonly string[]).includes(v)) return fail('Choose a rating from the list.'); out.rating = v || null; }
  if ('emailOptOutPresent' in raw) out.emailOptOut = raw.emailOptOut === 'on'; // an unticked box sends nothing, so the form says it was there
  return { ok: true, value: out };
}

const UTM = [['utmSource', 'utm_source'], ['utmMedium', 'utm_medium'], ['utmCampaign', 'utm_campaign'], ['utmAdSet', 'utm_adset'], ['utmAdName', 'utm_content']] as const;
/** What only a new lead has: a follow-up date (it becomes a to-do) and where the lead came from. */
export function validateNewLeadExtras(raw: Record<string, unknown>): Result<{ followUp: string | null; utm: Record<string, string> | null }> {
  const d = str(raw.nextFollowUp); if (d && !isDay(d)) return fail('Choose a valid follow-up date.');
  const utm: Record<string, string> = {};
  for (const [name, key] of UTM) { const v = str(raw[name]); if (v.length > 200) return fail('Each UTM value can be at most 200 characters.'); if (v) utm[key] = v; }
  return { ok: true, value: { followUp: d || null, utm: Object.keys(utm).length ? utm : null } };
}
const isDay = (d: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false; const t = Date.parse(d); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; };

export const shownFields = (fields: readonly OwnField[], section?: LeadFormSection) => fields.filter(f => !f.archived && (!section || f.section === section));
export const ownFieldName = (key: string) => `f_${key}`;
/** Turns the form's `f_<key>` entries into typed values. Null clears a value. Null as a whole means the form had none of these fields, so they are left alone. */
export function readOwnValues(raw: Record<string, unknown>, fields: readonly OwnField[]): Result<Record<string, string | number | boolean | null> | null> {
  const shown = shownFields(fields); if (!shown.length || !('ownFieldsPresent' in raw)) return { ok: true, value: null };
  const out: Record<string, string | number | boolean | null> = {};
  for (const f of shown) {
    const v = str(raw[ownFieldName(f.key)]);
    if (f.kind === 'yes_no') { out[f.key] = v === 'on' ? true : null; continue; } // an unticked box is stored as nothing, like an empty answer
    if (!v) { if (f.required) return fail(`"${f.label}" is required.`); out[f.key] = null; continue; }
    if (f.kind === 'number' || f.kind === 'currency') { const n = v.replace(/,/g, ''); if (!/^-?\d{1,14}(\.\d+)?$/.test(n) || (f.kind === 'currency' && !/^-?\d+(\.\d{1,2})?$/.test(n))) return fail(`"${f.label}" must be ${f.kind === 'currency' ? 'an amount with at most 2 decimals' : 'a number'}.`); out[f.key] = Number(n); continue; }
    if (f.kind === 'date' && !isDay(v)) return fail(`"${f.label}" must be a valid date.`);
    if (f.kind === 'datetime' && !(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(v) && isDay(v.slice(0, 10)))) return fail(`"${f.label}" must be a valid date and time.`);
    if (v.length > 2000) return fail(`"${f.label}" must be at most 2000 characters.`);
    out[f.key] = v;
  }
  return { ok: true, value: out };
}

/** Reads stored fields without trusting their shape. */
export function parseOwnFields(raw: unknown): OwnField[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((f): f is OwnField => !!f && typeof f === 'object' && typeof f.key === 'string' && typeof f.label === 'string' && (OWN_FIELD_KINDS as readonly unknown[]).includes(f.kind) && LEAD_FORM_SECTIONS.some(([k]) => k === f.section));
}
/** Tidies what the settings screen sends. Fields without a key are new and get one from their name. */
export function validateOwnFields(raw: unknown): Result<OwnField[]> {
  if (!Array.isArray(raw) || raw.length > MAX_OWN_FIELDS) return fail(`A lead can have at most ${MAX_OWN_FIELDS} fields of your own.`);
  const taken = raw.map(f => str((f as OwnField | null)?.key)).filter(Boolean), names = new Set<string>(), out: OwnField[] = [];
  for (const x of raw as Partial<OwnField>[]) {
    const label = str(x?.label).replace(/\s+/g, ' '); if (!label || label.length > 60) return fail('Every field needs a name of up to 60 characters.');
    if (names.has(label.toLowerCase())) return fail(`There are two fields called "${label}".`); names.add(label.toLowerCase());
    if (!(OWN_FIELD_KINDS as readonly unknown[]).includes(x.kind) || !LEAD_FORM_SECTIONS.some(([k]) => k === x.section)) return fail(`The field "${label}" is not valid.`);
    let key = str(x.key); if (!key) { key = uniqueKey(fieldSlug(label).slice(0, 36), taken, '_'); taken.push(key); }
    const f: OwnField = { key, label, kind: x.kind!, section: x.section! };
    if (f.kind === 'choice') {
      f.options = [...new Set((Array.isArray(x.options) ? x.options : []).map(o => str(o).replace(/\s+/g, ' ')).filter(Boolean))];
      if (f.options.length > 60 || f.options.some(o => o.length > 80)) return fail(`"${label}" can have up to 60 choices of up to 80 characters each.`);
      if (x.required && !f.options.length) return fail(`Add choices to "${label}" before making it required.`);
    }
    if (x.required === true && f.kind !== 'yes_no') f.required = true; if (x.archived === true) f.archived = true;
    if (f.kind === 'currency' && /^[A-Z]{3}$/.test(str(x.currency))) f.currency = str(x.currency);
    out.push(f);
  }
  return { ok: true, value: out };
}

/** Ready-made sets a business can add with one press, kept as data in config/lead-field-sets.json. Dropdowns without choices are filled in by the business. */
export type LeadFieldSet = { key: string; /** Its name when a new business is set up, and the word beginnings that suggest it. */ title: string; words: string[]; question: string; summary: string; button: string; fields: OwnField[] };
export const LEAD_FIELD_SETS = rawSets as LeadFieldSet[];
/** The ready-made set that fits how a new business describes itself, if any. A hint from its own words: the person sees it and can leave it out. */
export const fieldSetFor = (text: string) => { const said = text.toLowerCase().split(/[^\p{L}\p{M}]+/u); return LEAD_FIELD_SETS.find(s => said.some(w => s.words.some(x => w.startsWith(x)))); };
/** The fields of a set that are not there yet, compared by key and by name. */
export const missingFields = (set: LeadFieldSet, have: readonly OwnField[]) => set.fields.filter(c => !have.some(f => f.key === c.key || f.label.toLowerCase() === c.label.toLowerCase()));
