import { getCrmContext } from '../../../../../lib/crm/context';
import { isManager, listLeads, listOwnFields, ownValues } from '../../../../../lib/crm/service';
import { parseListParams } from '../../../../../lib/crm/validate';
import { PAGE_SIZE, SOURCE_LABEL } from '../../../../../lib/crm/types';

const cell = (v: string | number | null | undefined) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** CSV of the leads matching the list's filters. Managers only; capped at 2,000 rows; contact details hidden by role stay hidden. */
export async function GET(req: Request) {
  const c = await getCrmContext(); if (!c) return new Response('Sign in first.', { status: 401 });
  if (!isManager(c.role)) return new Response('Only managers can export leads.', { status: 403 });
  const u = new URL(req.url).searchParams, sp: Record<string, string[]> = {}; for (const k of new Set(u.keys())) sp[k] = u.getAll(k); const base = parseListParams(sp, c.stages);
  const own = await listOwnFields(c);
  const lines = [[...'Name,Phone,Email,Source,Stage,Notes,Tags,Calls,Campaign,Created,Company,Title,Mobile,Second email,Website,Industry,Employees,Annual revenue,Rating,Email opt out,Street,City,State,Zip code,Country'.split(','), ...own.map(f => f.label)].map(cell).join(',')];
  for (let page = 1; page <= Math.ceil(2000 / PAGE_SIZE); page++) {
    const r = await listLeads(c, { ...base, page }); if (!r.ok) return new Response(r.error, { status: 500 });
    const mine = own.length ? await ownValues(c, r.value.rows.map(l => l.id)) : new Map<string, never>();
    for (const l of r.value.rows) lines.push([l.fullName, l.contactHidden ? '' : l.phone, l.contactHidden ? '' : l.email, SOURCE_LABEL[l.source], l.stage, l.summary, (l.tags ?? []).join('; '), l.callAttempts ?? 0, l.utm?.campaign ?? '', l.createdAt.slice(0, 10),
      l.company, l.title, l.contactHidden ? '' : l.mobile, l.contactHidden ? '' : l.secondaryEmail, l.website, l.industry, l.employeesCount, l.annualRevenue, l.rating, l.emailOptOut ? 'Yes' : '', l.street, l.city, l.state, l.zipCode, l.country,
      ...own.map(f => { const v = (mine.get(l.id) as Record<string, string | number | boolean> | undefined)?.[f.key]; return v === true ? 'Yes' : v === false ? 'No' : v; })].map(cell).join(','));
    if (page >= r.value.pageCount) break;
  }
  return new Response('﻿' + lines.join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="leads.csv"', 'cache-control': 'no-store' } });
}
