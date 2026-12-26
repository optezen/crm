// Pure CSV reading for the lead import. Excel: File > Save As > "CSV UTF-8".
import { LEAD_SOURCES } from './types.ts';

/** RFC 4180-style parser: quoted cells, doubled quotes, commas/newlines inside quotes, BOM, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

const ALIAS: Record<string, string> = {
  name: 'fullName', fullname: 'fullName', 'full name': 'fullName', 'lead name': 'fullName', 'patient name': 'fullName', patient: 'fullName', 'customer name': 'fullName', customer: 'fullName', 'client name': 'fullName', client: 'fullName', 'contact name': 'fullName',
  phone: 'phone', mobile: 'phone', 'phone number': 'phone', 'mobile number': 'phone', 'mobile no': 'phone', 'phone no': 'phone', 'contact number': 'phone', 'contact no': 'phone', whatsapp: 'phone', 'whatsapp number': 'phone', number: 'phone',
  email: 'email', 'e-mail': 'email', 'email address': 'email', 'email id': 'email', 'mail id': 'email', source: 'source', 'lead source': 'source',
  stage: 'stage', status: 'stage', 'lead status': 'stage', 'appointment status': 'stage', 'lead stage': 'stage',
  notes: 'summary', note: 'summary', summary: 'summary', remarks: 'summary', comments: 'summary', requirement: 'summary',
};
export const MAX_IMPORT_ROWS = 500;

/** Where a column can go. `extra` keeps the value in the lead's notes with the column's own name in front; blank leaves the column out. */
export const IMPORT_TARGETS = [['fullName', 'Name'], ['phone', 'Phone'], ['email', 'Email'], ['source', 'Source'], ['stage', 'Stage'], ['summary', 'What they need'], ['extra', 'Keep in notes'], ['', 'Do not import']] as const;
export type ImportTarget = (typeof IMPORT_TARGETS)[number][0];
const SINGLE = new Set(['fullName', 'phone', 'email', 'source', 'stage']);
const headerKey = (h: string) => h.trim().toLowerCase().replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();

/** First guess for each column. Two columns never claim the same single field; anything unknown is kept in the notes so no data is lost. */
export function suggestMapping(headers: string[]): ImportTarget[] {
  const used = new Set<string>();
  return headers.map(h => { const k = ALIAS[headerKey(h)]; if (!k) return h.trim() ? 'extra' : ''; if (SINGLE.has(k)) { if (used.has(k)) return 'extra'; used.add(k); } return k as ImportTarget; });
}

/** Header row + data rows -> lead inputs (still validated per row by createLead). Without a mapping unknown columns are ignored; an unknown source becomes "other". */
export function leadsFromCsv(text: string, opts: { mapping?: string[]; stages?: readonly string[] } = {}): { ok: true; rows: { line: number; data: Record<string, string> }[] } | { ok: false; error: string } {
  const all = parseCsv(text);
  if (all.length < 2) return { ok: false, error: 'The file needs a header row and at least one lead.' };
  const known = new Set<string>(IMPORT_TARGETS.map(t => t[0]));
  const cols = opts.mapping ? all[0].map((_, j) => (known.has(opts.mapping![j]) ? opts.mapping![j] : '')) : all[0].map(h => ALIAS[headerKey(h)] ?? '');
  if (!cols.includes('fullName')) return { ok: false, error: opts.mapping ? 'Choose which column holds the name.' : 'Add a "Name" column (other columns: Phone, Email, Source, Stage, Notes).' };
  const twice = cols.find((k, j) => SINGLE.has(k) && cols.indexOf(k) !== j);
  if (opts.mapping && twice) return { ok: false, error: `Two columns are set to ${IMPORT_TARGETS.find(t => t[0] === twice)![1]}. Keep one and send the other to notes.` };
  if (all.length - 1 > MAX_IMPORT_ROWS) return { ok: false, error: `Import up to ${MAX_IMPORT_ROWS} leads at a time; this file has ${all.length - 1}. Split it and import the parts.` };
  const rows = all.slice(1).map((r, i) => {
    const data: Record<string, string> = {}, extra: string[] = [];
    cols.forEach((k, j) => { const v = (r[j] ?? '').trim(); if (!k || !v) return;
      if (k === 'extra') extra.push(`${all[0][j].trim() || `Column ${j + 1}`}: ${v}`); else if (k === 'summary' && data.summary) data.summary += `\n${v}`; else if (!data[k]) data[k] = v; });
    if (data.source) { const v = data.source.toLowerCase().replace(/[\s-]+/g, '_'); const hit = (LEAD_SOURCES as readonly string[]).includes(v); if (!hit && opts.mapping) extra.push(`Source: ${data.source}`); data.source = hit ? v : 'other'; }
    if (data.stage && opts.stages) { const hit = opts.stages.find(s => s.toLowerCase() === data.stage.toLowerCase()); if (hit) data.stage = hit; else { extra.push(`Status: ${data.stage}`); delete data.stage; } }
    if (data.phone && opts.mapping) data.phone = data.phone.replace(/^'/, '').replace(/[\s().-]/g, '');
    if (extra.length) data.summary = [data.summary, ...extra].filter(Boolean).join('\n').slice(0, 2000);
    return { line: i + 2, data };
  });
  return { ok: true, rows };
}

/** A Google Sheets link -> the address of its CSV copy. The address is rebuilt from the id, so nothing but docs.google.com is ever fetched. */
export function sheetCsvUrl(link: string): string | null {
  let u: URL; try { u = new URL(link.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com') return null;
  const id = /^\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,100})(?:\/|$)/.exec(u.pathname)?.[1]; if (!id) return null;
  const gid = /(?:^|[?#&])gid=(\d{1,12})/.exec(u.hash)?.[1] ?? u.searchParams.get('gid') ?? '';
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${/^\d{1,12}$/.test(gid) ? `&gid=${gid}` : ''}`;
}
