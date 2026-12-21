import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Card } from '../../../../../components/ui/Card';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { day, money, totalByCurrency } from '../../../../../lib/crm/money';
import { Field } from '../../../../../components/ui/Field';
import { updateAccountAction } from '../actions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function AccountDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data: account, error } = await sb.from('accounts')
    .select('id, organization_id, created_by, name, industry, website, phone, notes, created_at, updated_at')
    .eq('id', id).eq('organization_id', s.organizationId).maybeSingle();
  if (error || !account) notFound();
  const { data: deals, error: dealsError } = await sb.from('deals')
    .select('id, title, amount, currency, stage, win_probability, expected_close_date')
    .eq('organization_id', s.organizationId).eq('account_id', id).order('created_at', { ascending: false }).limit(100);
  const editable = account.created_by === s.userId || ['owner', 'admin', 'manager'].includes(s.role);
  const open = (deals ?? []).filter(d => !d.stage.startsWith('Closed')), won = (deals ?? []).filter(d => d.stage === 'Closed Won');

  return <div className="stack">
    <PageHeader title={account.name} back={{ href: '/work/accounts', label: 'Accounts' }} description={account.industry || undefined} />
    <div className="figures">
      <div><span className="fl">Open pipeline</span><span className="fv">{totalByCurrency(open, d => Number(d.amount))}</span><span className="fs">{open.length} open {open.length === 1 ? 'deal' : 'deals'}</span></div>
      <div><span className="fl">Weighted forecast</span><span className="fv">{totalByCurrency(open, d => Number(d.amount) * d.win_probability / 100)}</span><span className="fs">Adjusted for win probability</span></div>
      <div><span className="fl">Won</span><span className="fv">{totalByCurrency(won, d => Number(d.amount))}</span><span className="fs">{won.length} closed {won.length === 1 ? 'deal' : 'deals'}</span></div>
    </div>
    <div className="rec">
    <Card title="Deals" action={<Link href="/work/deals">All deals</Link>}>
      {dealsError ? <p className="err" role="alert">Could not load this account’s deals. Refresh and try again.</p>
        : !deals?.length ? <p className="muted">No deals are linked to this account.</p>
          : <div className="table-wrap" role="region" aria-label="Deals" tabIndex={0}><table><thead><tr><th scope="col">Deal</th><th scope="col">Stage</th><th scope="col">Expected close</th><th scope="col" className="right">Amount</th></tr></thead>
            <tbody>{deals.map(d => <tr key={d.id}><td><Link href={`/work/deals/${d.id}`}>{d.title}</Link></td><td>{d.stage}</td><td>{d.expected_close_date ? day(d.expected_close_date) : <span className="muted">Not set</span>}</td><td className="right">{money(Number(d.amount), d.currency)}</td></tr>)}</tbody></table></div>}
    </Card>
    <Card title="Company details" description={editable ? undefined : 'Only the account creator and managers can edit this.'}>
      {editable ? <ActionForm action={updateAccountAction} submit="Save account">
        <input type="hidden" name="accountId" value={account.id} />
        <div className="form-grid">
          <Field id="name" name="name" label="Company name" required maxLength={120} defaultValue={account.name} />
          <Field id="industry" name="industry" label="Industry" maxLength={80} defaultValue={account.industry ?? ''} />
          <Field id="website" name="website" label="Website" maxLength={200} defaultValue={account.website ?? ''} />
          <Field id="phone" name="phone" label="Phone" type="tel" maxLength={40} defaultValue={account.phone ?? ''} />
          <div className="field wide"><label htmlFor="notes">Notes</label><textarea id="notes" name="notes" className="input" maxLength={2000} rows={4} defaultValue={account.notes ?? ''} /></div>
        </div>
      </ActionForm> : <dl className="kv">
        <dt>Industry</dt><dd>{account.industry || 'Not set'}</dd><dt>Website</dt><dd>{account.website || 'Not set'}</dd>
        <dt>Phone</dt><dd>{account.phone || 'Not set'}</dd><dt>Notes</dt><dd>{account.notes || 'Not set'}</dd>
      </dl>}
    </Card>
    </div>
  </div>;
}
