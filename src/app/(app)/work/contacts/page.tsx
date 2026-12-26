import Link from 'next/link';
import { getCrmContext } from '../../../../lib/crm/context';
import { listMembers } from '../../../../lib/crm/service';
import { ContactsTable, type ContactRowView } from '../../../../components/crm/ContactsTable';
import { ListFilters, ListFilterTools } from '../../../../components/crm/ListFilters';
import { ContactHead } from '../../../../components/crm/ContactHead';
import { ViewPicker } from '../../../../components/crm/ViewPicker';
import type { SavedViewItem } from '../../../../components/crm/SavedViewsBar';
import { CONTACT_PAGE_SIZE, NO_CONTACT_FILTERS, contactFilterCount, contactHref, contactQuery, filterContacts, parseContactParams } from '../../../../lib/crm/contact-list';
import { Notice } from '../../../../components/ui/Notice';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' });

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ [k: string]: string | string[] | undefined }> }) {
  const ctx = await getCrmContext();
  if (!ctx) return null;
  const p = parseContactParams(await searchParams);

  const [membersRes, accountsRes, viewsRes] = await Promise.all([
    listMembers(ctx),
    ctx.db.from('accounts').select('id, name').eq('organization_id', ctx.organizationId).order('name').limit(200),
    ctx.db.from('saved_views').select('id, name, query_string, is_shared, created_by').eq('organization_id', ctx.organizationId).eq('module', 'contacts').order('created_at'),
  ]);
  const members = membersRes.ok ? membersRes.value : [];
  const ownerName = new Map(members.map(m => [m.userId, m.email.split('@')[0]]));
  const accounts = (accountsRes.data ?? []) as { id: string; name: string }[];
  const customViews = (viewsRes.data ?? []) as SavedViewItem[];

  const { data, count, error } = await filterContacts(ctx.db.from('crm_contact_list')
    .select('id, full_name, title, lead_source, owner_id, account_id, account_name, phone, email, contact_hidden, tags, mailing_city, mailing_country, lead_count, deal_count, won_amount, created_at', { count: 'exact' })
    .eq('organization_id', ctx.organizationId), p, ctx).range((p.page - 1) * CONTACT_PAGE_SIZE, p.page * CONTACT_PAGE_SIZE - 1);

  const total = count ?? 0, pages = Math.max(1, Math.ceil(total / CONTACT_PAGE_SIZE)), manager = ctx.role !== 'employee';
  const filtered = Boolean(p.q) || contactFilterCount(p) > 0;
  const href = (change: Parameters<typeof contactHref>[1]) => contactHref(p, change);
  const currentQuery = contactQuery(p, { page: null });

  const rows: ContactRowView[] = ((data ?? []) as Record<string, unknown>[]).map(r => ({
    id: String(r.id),
    name: String(r.full_name ?? ''),
    title: (r.title as string | null) ?? null,
    accountName: (r.account_name as string | null) ?? null,
    accountId: (r.account_id as string | null) ?? null,
    phone: (r.phone as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    hidden: Boolean(r.contact_hidden),
    owner: r.owner_id ? (ownerName.get(String(r.owner_id)) ?? 'Member') : 'Unassigned',
    source: (r.lead_source as string | null) ?? null,
    city: (r.mailing_city as string | null) ?? null,
    country: (r.mailing_country as string | null) ?? null,
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    leadCount: Number(r.lead_count ?? 0),
    dealCount: Number(r.deal_count ?? 0),
    wonAmount: Number(r.won_amount ?? 0),
    created: r.created_at ? fmt(String(r.created_at)) : '',
  }));

  const view = (label: string, key: string) => ({ label, href: href({ ...NO_CONTACT_FILTERS, q: null, view: key }), active: p.view === key && !filtered });
  const presets = [view('All contacts', 'all'), view('My contacts', 'mine'), view('With deals', 'deals'), view('Customers who paid', 'paid'), view('New this week', 'recent')];
  const has: [string, string][] = [['', 'Any'], ['present', 'Has one'], ['missing', 'None']];

  return (
    <div className="stack zl">
      <ContactHead exportHref={manager ? `/work/contacts/export${currentQuery ? `?${currentQuery}` : ''}` : undefined}
        picker={<ViewPicker module="contacts" presets={presets} customViews={customViews} currentQuery={currentQuery} currentUserId={ctx.userId} manager={manager} />} />

      {error ? (
        <Notice title="Contacts could not be loaded">
          {error.message.includes('crm_contact_list')
            ? 'The database needs an update first. Ask whoever looks after it to apply migration 0050.'
            : 'Refresh the page. If this continues, check your workspace access.'}
        </Notice>
      ) : (
        <ListFilters
          boxed
          what="contacts"
          path="/work/contacts"
          q={p.q}
          placeholder="Search name, phone or email"
          keep={{ view: p.view === 'all' ? '' : p.view, sort: p.sort === 'name' ? 'name' : '', dir: p.dir === 'asc' ? 'asc' : '' }}
          clearHref={href(NO_CONTACT_FILTERS)}
          groups={[
            { kind: 'select', name: 'owner', title: 'Owner', value: p.owner, options: [['', 'Anyone'], ['none', 'Nobody yet'], ...members.map(m => [m.userId, m.userId === ctx.userId ? 'Me' : m.email.split('@')[0]!] as [string, string])] },
            { kind: 'select', name: 'account', title: 'Account', value: p.account, options: [['', 'Any account'], ...accounts.map(a => [a.id, a.name] as [string, string])] },
            { kind: 'text', name: 'tag', title: 'Tag', value: p.tag, placeholder: 'For example VIP' },
            { kind: 'text', name: 'source', title: 'Source', value: p.source, placeholder: 'For example Website' },
            { kind: 'pick', name: 'phone', title: 'Phone number', value: p.phone, options: has },
            { kind: 'pick', name: 'email', title: 'Email', value: p.email, options: has },
            { kind: 'dates', title: 'Date added', from: 'from', to: 'to', a: p.from, b: p.to },
          ]}
        >
          <ContactsTable
            rows={rows}
            manager={manager}
            lead={<ListFilterTools />}
            sort={{
              by: p.sort,
              dir: p.dir,
              name: href({ sort: 'name', dir: p.sort === 'name' && p.dir === 'asc' ? 'desc' : 'asc', page: null }),
              created: href({ sort: 'created', dir: p.sort === 'created' && p.dir === 'desc' ? 'asc' : 'desc', page: null }),
            }}
            total={total}
            range={`${((p.page - 1) * CONTACT_PAGE_SIZE + 1).toLocaleString('en-IN')} to ${Math.min(total, p.page * CONTACT_PAGE_SIZE).toLocaleString('en-IN')}`}
            prev={p.page > 1 ? href({ page: p.page - 1 }) : undefined}
            next={p.page < pages ? href({ page: p.page + 1 }) : undefined}
            empty={
              <div className="empty-state">
                <strong>{filtered || p.view !== 'all' ? 'No contacts match' : 'No contacts yet'}</strong>
                <p>{filtered || p.view !== 'all' ? 'Change the search or clear the filters.' : 'Add your first contact. New leads also create one.'}</p>
                {filtered || p.view !== 'all' ? <Link href="/work/contacts" className="btn">Show all contacts</Link> : <Link href="/work/contacts/new" className="btn primary">Create contact</Link>}
              </div>
            }
          />
        </ListFilters>
      )}
    </div>
  );
}
