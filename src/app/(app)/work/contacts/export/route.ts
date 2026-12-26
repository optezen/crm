import { NextResponse } from 'next/server';
import { getCrmContext } from '../../../../../lib/crm/context';
import { listMembers } from '../../../../../lib/crm/service';
import { filterContacts, parseContactParams } from '../../../../../lib/crm/contact-list';

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(req: Request) {
  const ctx = await getCrmContext();
  if (!ctx) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  if (ctx.role === 'employee') return NextResponse.json({ error: 'Only managers and above can export contacts.' }, { status: 403 });

  const params = parseContactParams(Object.fromEntries(new URL(req.url).searchParams));

  const query = filterContacts(ctx.db.from('crm_contact_list')
    .select('id, full_name, title, account_name, phone, email, secondary_phone, lead_source, owner_id, mailing_city, mailing_country, tags, deal_count, won_amount, created_at, contact_hidden')
    .eq('organization_id', ctx.organizationId), params, ctx)
    .limit(2000);

  const [{ data, error }, membersRes] = await Promise.all([query, listMembers(ctx)]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const ownerMap = new Map((membersRes.ok ? membersRes.value : []).map(m => [m.userId, m.email.split('@')[0]]));
  const header = ['Name', 'Title', 'Account', 'Phone', 'Secondary Phone', 'Email', 'Source', 'Owner', 'City', 'Country', 'Tags', 'Deals', 'Won Amount', 'Created'];
  const lines = [header.map(csvCell).join(',')];

  for (const r of data ?? []) {
    lines.push([
      r.full_name,
      r.title ?? '',
      r.account_name ?? '',
      r.contact_hidden ? '' : (r.phone ?? ''),
      r.contact_hidden ? '' : (r.secondary_phone ?? ''),
      r.contact_hidden ? '' : (r.email ?? ''),
      r.lead_source ?? '',
      r.owner_id ? (ownerMap.get(r.owner_id) ?? '') : '',
      r.mailing_city ?? '',
      r.mailing_country ?? '',
      Array.isArray(r.tags) ? r.tags.join('; ') : '',
      r.deal_count ?? 0,
      r.won_amount ?? 0,
      r.created_at,
    ].map(csvCell).join(','));
  }

  return new NextResponse(lines.join('\r\n'), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="contacts.csv"',
    },
  });
}
