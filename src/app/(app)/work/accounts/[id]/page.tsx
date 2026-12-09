import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Card } from '../../../../../components/ui/Card';
import { Field } from '../../../../../components/ui/Field';
import { updateAccountAction } from '../actions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const money = (amount: number, currency: string) => new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);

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
  const openAmount = (deals ?? []).filter(d => !['Closed Won', 'Closed Lost'].includes(d.stage)).reduce((sum, d) => sum + Number(d.amount), 0);
  const weightedAmount = (deals ?? []).filter(d => !['Closed Won', 'Closed Lost'].includes(d.stage)).reduce((sum, d) => sum + Number(d.amount) * d.win_probability / 100, 0);

  return <div className="stack">
    <div><Link href="/work/accounts" className="crumb">← Accounts</Link></div>
    <div className="top"><div><span className="eyebrow">Work Mode · Account</span><h1>{account.name}</h1>
      <p className="muted">{account.industry || 'Company record'}{account.website ? ` · ${account.website}` : ''}</p></div>
      <Link href="/work/deals" className="btn primary">View deals</Link></div>

    <div className="grid cols-3">
      <Card title="Open pipeline"><strong>{money(openAmount, 'INR')}</strong></Card>
      <Card title="Weighted forecast"><strong>{money(weightedAmount, 'INR')}</strong></Card>
      <Card title="Deals"><strong>{deals?.length ?? 0}</strong></Card>
    </div>

    <Card title="Company details" description={editable ? 'Edit the information your team uses for this account.' : 'Only the account creator and workspace managers can edit this account.'}>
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
        <dt>Industry</dt><dd>{account.industry || '—'}</dd><dt>Website</dt><dd>{account.website || '—'}</dd>
        <dt>Phone</dt><dd>{account.phone || '—'}</dd><dt>Notes</dt><dd>{account.notes || '—'}</dd>
      </dl>}
    </Card>

    <Card title={`Deals (${deals?.length ?? 0})`} description="Deals converted from leads or created against this company appear here.">
      {dealsError ? <p className="err" role="alert">Could not load this account’s deals. Refresh and try again.</p>
        : !deals?.length ? <p className="muted">No deals are linked to this account yet.</p>
          : <div className="stack">{deals.map(d => <div key={d.id} className="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--line, #e2e8f0)', padding: '8px 0' }}>
            <div><strong><Link href={`/work/deals/${d.id}`}>{d.title}</Link></strong><div className="muted">{d.stage} · {d.win_probability}%{d.expected_close_date ? ` · closes ${d.expected_close_date}` : ''}</div></div>
            <strong>{money(Number(d.amount), d.currency)}</strong>
          </div>)}</div>}
    </Card>
  </div>;
}
