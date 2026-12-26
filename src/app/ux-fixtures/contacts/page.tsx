import { Frame } from '../fixture';
import { ContactHead } from '../../../components/crm/ContactHead';
import { ViewPicker } from '../../../components/crm/ViewPicker';
import { ContactsTable } from '../../../components/crm/ContactsTable';
import { ListFilters, ListFilterTools } from '../../../components/crm/ListFilters';
// Sample data only: the contact list with its real header, filter panel and table.
const base = { hidden: false, accountId: null, accountName: null, title: null, source: null, city: null, country: null, tags: [], leadCount: 1, dealCount: 0, wonAmount: 0, created: '21 Dec 26' };
const rows = [
  { ...base, id: 'c1', name: 'Asha Rao', title: 'Owner', accountId: 'k1', accountName: 'Rao Interiors', phone: '+919845012345', email: 'asha@example.com', owner: 'priya', source: 'Website', city: 'Bengaluru', country: 'India', tags: ['VIP'], dealCount: 2, wonAmount: 120000 },
  { ...base, id: 'c2', name: 'Ben Joseph', phone: '+919800000002', email: 'ben@example.com', owner: 'priya', dealCount: 1 },
  { ...base, id: 'c3', name: 'Chitra Menon', phone: null, email: 'chitra@example.com', owner: 'Unassigned' },
];
const here = '/ux-fixtures/contacts', has: [string, string][] = [['', 'Any'], ['present', 'Has one'], ['missing', 'None']];
export default function Page() {
  return <Frame><div className="stack zl">
    <ContactHead exportHref="/work/contacts/export" picker={<ViewPicker module="contacts" presets={[{ label: 'All contacts', href: here, active: false }, { label: 'My contacts', href: here, active: false }, { label: 'With deals', href: here, active: false }]} customViews={[{ id: 'v1', name: 'Key customers', query_string: 'tag=VIP', is_shared: true, created_by: 'u2' }]} currentQuery="tag=VIP" currentUserId="u1" manager />} />
    <ListFilters boxed what="contacts" path="/work/contacts" q="" placeholder="Search name, phone or email" keep={{}} clearHref={here} groups={[
      { kind: 'select', name: 'owner', title: 'Owner', value: '', options: [['', 'Anyone'], ['none', 'Nobody yet'], ['u2', 'priya']] }, { kind: 'select', name: 'account', title: 'Account', value: '', options: [['', 'Any account'], ['k1', 'Rao Interiors']] },
      { kind: 'text', name: 'tag', title: 'Tag', value: 'VIP' }, { kind: 'text', name: 'source', title: 'Source', value: '' }, { kind: 'pick', name: 'phone', title: 'Phone number', value: '', options: has }, { kind: 'pick', name: 'email', title: 'Email', value: '', options: has }, { kind: 'dates', title: 'Date added', from: 'from', to: 'to', a: '', b: '' }]}>
      <ContactsTable rows={rows} manager lead={<ListFilterTools />} total={3} range="1 to 3" sort={{ by: 'created', dir: 'desc', name: here, created: here }} />
    </ListFilters></div></Frame>;
}
