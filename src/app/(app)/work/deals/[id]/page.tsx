import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { opsAccess, opsEnabled } from '../../../../../lib/operations/ops';
import { Card } from '../../../../../components/ui/Card';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { day, money } from '../../../../../lib/crm/money';
import { Field } from '../../../../../components/ui/Field';
import { updateDealFormAction } from '../actions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function DealDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; saveError?: string }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data: deal, error } = await sb.from('deals')
    .select('id, organization_id, created_by, title, amount, currency, stage, win_probability, expected_close_date, lost_reason, account_id, lead_id, created_at, updated_at')
    .eq('id', id).eq('organization_id', s.organizationId).maybeSingle();
  if (error) return <Card title="Deal could not be loaded"><p className="err" role="alert">Refresh the page. If this continues, check your workspace access.</p></Card>;
  if (!deal) notFound();
  const { data: accounts, error: accountsError } = await sb.from('accounts')
    .select('id, name').eq('organization_id', s.organizationId).order('name').limit(500);
  const { data: visibleLead } = deal.lead_id
    ? await sb.from('crm_lead_list').select('id, full_name').eq('organization_id', s.organizationId).eq('id', deal.lead_id).maybeSingle()
    : { data: null };
  const editable = deal.created_by === s.userId || ['owner', 'admin', 'manager'].includes(s.role);
  const linkedAccount = deal.account_id && accounts?.find(a => a.id === deal.account_id);

  return <div className="stack">
    <PageHeader title={deal.title} back={{ href: '/work/deals', label: 'Deals' }} badge={<span className={`badge ${deal.stage === 'Closed Won' ? 'ok' : deal.stage === 'Closed Lost' ? 'late' : 'accent'}`}>{deal.stage}</span>}
      actions={opsEnabled(s.config, 'billing') && opsAccess(s.role, 'billing') && <Link className="btn" href={`/work/billing/new?deal=${deal.id}`}>Create bill</Link>} />
    <div className="figures">
      <div><span className="fl">Amount</span><span className="fv">{money(Number(deal.amount), deal.currency)}</span></div>
      <div><span className="fl">Weighted forecast</span><span className="fv">{money(Number(deal.amount) * deal.win_probability / 100, deal.currency)}</span><span className="fs">{deal.win_probability}% win probability</span></div>
      <div><span className="fl">Expected close</span><span className="fv">{day(deal.expected_close_date)}</span></div>
    </div>
    {deal.stage === 'Closed Lost' && deal.lost_reason && <p className="notice"><strong>Reason lost</strong>{deal.lost_reason}</p>}
    <div className="rec">
    <Card title="Deal details" description={editable ? undefined : 'Only the deal creator and managers can edit this.'}>
      {query.saved === '1' && <p className="ok" role="status">Deal saved.</p>}
      {query.saveError && <p className="err" role="alert">{query.saveError === '1' ? 'Could not save the deal. Check the details and your workspace access, then try again.' : query.saveError}</p>}
      {editable ? <form action={updateDealFormAction} className="stack">
        <input type="hidden" name="dealId" value={deal.id} />
        <input type="hidden" name="previousAccountId" value={deal.account_id ?? ''} />
        <div className="form-grid">
          <Field id="deal-title" name="title" label="Deal title" required maxLength={140} defaultValue={deal.title} />
          <Field id="deal-amount" name="amount" label="Amount" type="number" required min={0} max="999999999999.99" step="0.01" defaultValue={String(deal.amount)} />
          <Field id="deal-currency" name="currency" label="Currency code" required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" defaultValue={deal.currency} />
          <Field id="deal-close-date" name="expected_close_date" label="Expected close date" type="date" defaultValue={deal.expected_close_date ?? ''} />
          <div className="field"><label htmlFor="accountRef">Account</label>
            {accountsError ? <><input type="hidden" name="accountRef" value={deal.account_id ?? ''} /><p className="err" role="alert">Company choices could not be loaded. The current account will be kept.</p></>
              : <select id="accountRef" name="accountRef" className="input" defaultValue={deal.account_id ?? ''}>
                <option value="">No linked account</option>
                {deal.account_id && !linkedAccount && <option value={deal.account_id}>Current account</option>}
                {(accounts ?? []).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>}
          </div>
        </div>
        <div><button className="btn primary" type="submit">Save deal</button></div>
      </form> : <dl className="kv">
        <dt>Amount</dt><dd>{money(Number(deal.amount), deal.currency)}</dd>
        <dt>Expected close</dt><dd>{day(deal.expected_close_date)}</dd>
        <dt>Account</dt><dd>{linkedAccount ? <Link href={`/work/accounts/${linkedAccount.id}`}>{linkedAccount.name}</Link> : deal.account_id ? 'Linked account' : 'None'}</dd>
      </dl>}
      {accountsError && editable && <p className="muted">Account selection is temporarily unavailable.</p>}
    </Card>

    <Card title="Related records"><dl className="kv">
      <dt>Account</dt><dd>{linkedAccount ? <Link href={`/work/accounts/${linkedAccount.id}`}>{linkedAccount.name}</Link> : deal.account_id ? 'Linked, not visible to you' : 'None'}</dd>
      <dt>Lead</dt><dd>{visibleLead ? <Link href={`/work/leads/${visibleLead.id}`}>{visibleLead.full_name}</Link> : deal.lead_id ? 'Linked, not visible to you' : 'None'}</dd>
    </dl></Card>
    </div>
  </div>;
}
