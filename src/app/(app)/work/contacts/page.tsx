import Link from 'next/link';
import { getCrmContext } from '../../../../lib/crm/context';
import { listMembers } from '../../../../lib/crm/service';
import { ContactsTable, type ContactRowView } from '../../../../components/crm/ContactsTable';
import { SavedViewsBar, type SavedViewItem } from '../../../../components/crm/SavedViewsBar';
import { Icon } from '../../../../components/ui/Icon';
import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';

const PAGE = 25;
const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' });
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? '';

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ [k: string]: string | string[] | undefined }> }) {
  const ctx = await getCrmContext();
  if (!ctx) return null;
  const sp = await searchParams;
  const q = one(sp.q);
  const view = one(sp.view) || 'all';
  const owner = one(sp.owner);
  const accountId = one(sp.account);
  const tag = one(sp.tag);
  const source = one(sp.source);
  const sortBy = one(sp.sort) === 'name' ? 'name' : 'created';
  const dir = one(sp.dir) === 'asc' ? 'asc' : 'desc';
  const page = Math.max(1, Number(one(sp.page)) || 1);

  const [membersRes, accountsRes, viewsRes] = await Promise.all([
    listMembers(ctx),
    ctx.db.from('accounts').select('id, name').eq('organization_id', ctx.organizationId).order('name').limit(200),
    ctx.db.from('saved_views').select('id, name, query_string, is_shared, created_by').eq('organization_id', ctx.organizationId).eq('module', 'contacts').order('created_at'),
  ]);
  const members = membersRes.ok ? membersRes.value : [];
  const ownerName = new Map(members.map(m => [m.userId, m.email.split('@')[0]]));
  const accounts = (accountsRes.data ?? []) as { id: string; name: string }[];
  const customViews = (viewsRes.data ?? []) as SavedViewItem[];

  let query = ctx.db.from('crm_contact_list')
    .select('id, full_name, title, lead_source, owner_id, account_id, account_name, phone, email, contact_hidden, tags, mailing_city, mailing_country, lead_count, deal_count, won_amount, created_at', { count: 'exact' })
    .eq('organization_id', ctx.organizationId);

  if (view === 'mine') query = query.eq('owner_id', ctx.userId);
  else if (view === 'deals') query = query.gt('deal_count', 0);
  else if (view === 'paid') query = query.gt('won_amount', 0);
  else if (view === 'recent') {
    const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
    query = query.gte('created_at', weekAgo);
  }

  if (q) query = query.or(`full_name.ilike.%${q}%,title.ilike.%${q}%,account_name.ilike.%${q}%`);
  if (owner) query = query.eq('owner_id', owner);
  if (accountId) query = query.eq('account_id', accountId);
  if (tag) query = query.contains('tags', [tag]);
  if (source) query = query.ilike('lead_source', `%${source}%`);

  query = query.order(sortBy === 'name' ? 'full_name' : 'created_at', { ascending: dir === 'asc' });
  const { data, count, error } = await query.range((page - 1) * PAGE, page * PAGE - 1);

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const manager = ctx.role !== 'employee';

  const makeQs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string> = { view, q, owner, account: accountId, tag, source, sort: sortBy, dir, page: String(page) };
    for (const [k, v] of Object.entries({ ...base, ...patch })) {
      if (v && !(k === 'view' && v === 'all') && !(k === 'page' && v === '1') && !(k === 'sort' && v === 'created') && !(k === 'dir' && v === 'desc')) {
        p.set(k, v);
      }
    }
    return p.toString();
  };
  const href = (patch: Record<string, string | null>) => {
    const s = makeQs(patch);
    return s ? `/work/contacts?${s}` : '/work/contacts';
  };
  const currentQuery = makeQs({ page: null });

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

  const presets = [
    { label: 'All Contacts', href: '/work/contacts', active: view === 'all' && !q && !owner && !accountId && !tag && !source },
    { label: 'My Contacts', href: href({ view: 'mine', page: '1' }), active: view === 'mine' },
    { label: 'With Deals', href: href({ view: 'deals', page: '1' }), active: view === 'deals' },
    { label: 'Paid Customers', href: href({ view: 'paid', page: '1' }), active: view === 'paid' },
    { label: 'New This Week', href: href({ view: 'recent', page: '1' }), active: view === 'recent' },
  ];

  const startRow = total === 0 ? 0 : (page - 1) * PAGE + 1;
  const endRow = Math.min(total, page * PAGE);
  const filterCount = [q, owner, accountId, tag, source].filter(Boolean).length;

  return (
    <div className="stack">
      <PageHeader
        title="Contacts"
        badge={!error && <span className="muted">{total.toLocaleString()} {total === 1 ? 'contact' : 'contacts'}</span>}
        actions={
          <span className="row" style={{ gap: 8 }}>
            {manager && (
              <a className="btn" href={`/work/contacts/export${currentQuery ? `?${currentQuery}` : ''}`}>
                <Icon name="download" size={15} />Export CSV
              </a>
            )}
            <Link href="/work/contacts/new" className="btn primary">Create Contact</Link>
          </span>
        }
      />

      <SavedViewsBar
        module="contacts"
        basePath="/work/contacts"
        presets={presets}
        customViews={customViews}
        currentQuery={currentQuery}
        currentUserId={ctx.userId}
        manager={manager}
      />

      {error ? (
        <Notice title="Contacts could not be loaded">
          {error.message.includes('crm_contact_list')
            ? 'Database migration 0050_zoho_records_parity.sql is required for the upgraded Contacts view.'
            : 'Refresh the page. If this continues, check your workspace access.'}
        </Notice>
      ) : (
        <div className="lf-grid" style={{ display: 'grid', gridTemplateColumns: '250px minmax(0, 1fr)', gap: 14, alignItems: 'start' }}>
          <aside className="card stack" style={{ padding: 14, gap: 12 }} aria-label="Filter contacts">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <strong className="small">Filter Contacts by {filterCount > 0 && <span className="count">{filterCount}</span>}</strong>
              {filterCount > 0 && <Link href="/work/contacts" className="small">Reset</Link>}
            </div>
            <form method="get" action="/work/contacts" className="stack" style={{ gap: 10 }}>
              {view !== 'all' && <input type="hidden" name="view" value={view} />}
              <label className="field small">
                <span>Search</span>
                <input className="input sm" name="q" defaultValue={q} placeholder="Name, title, account..." />
              </label>
              <label className="field small">
                <span>Contact Owner</span>
                <select className="input sm" name="owner" defaultValue={owner}>
                  <option value="">Any owner</option>
                  {members.map(m => <option key={m.userId} value={m.userId}>{m.email.split('@')[0]}</option>)}
                </select>
              </label>
              <label className="field small">
                <span>Account</span>
                <select className="input sm" name="account" defaultValue={accountId}>
                  <option value="">Any account</option>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
              <label className="field small">
                <span>Tag</span>
                <input className="input sm" name="tag" defaultValue={tag} placeholder="e.g. VIP" />
              </label>
              <label className="field small">
                <span>Lead Source</span>
                <input className="input sm" name="source" defaultValue={source} placeholder="e.g. Website" />
              </label>
              <button className="btn primary sm" type="submit">Apply filters</button>
            </form>
          </aside>

          <ContactsTable
            rows={rows}
            manager={manager}
            sort={{
              by: sortBy,
              dir,
              name: href({ sort: 'name', dir: sortBy === 'name' && dir === 'asc' ? 'desc' : 'asc', page: '1' }),
              created: href({ sort: 'created', dir: sortBy === 'created' && dir === 'desc' ? 'asc' : 'desc', page: '1' }),
            }}
            range={total > 0 ? `${startRow}–${endRow} of ${total}` : undefined}
            empty={
              <div className="empty-state">
                <strong>No contacts match these filters</strong>
                <p>Create a new contact or clear your active filters.</p>
                <Link href="/work/contacts/new" className="btn primary">Create Contact</Link>
              </div>
            }
            footer={
              pages > 1 ? (
                <span className="row" style={{ gap: 6 }}>
                  <Link className="btn sm" aria-disabled={page <= 1} href={href({ page: String(Math.max(1, page - 1)) })}>Previous</Link>
                  <span className="small muted">Page {page} of {pages}</span>
                  <Link className="btn sm" aria-disabled={page >= pages} href={href({ page: String(Math.min(pages, page + 1)) })}>Next</Link>
                </span>
              ) : null
            }
          />
        </div>
      )}
    </div>
  );
}
