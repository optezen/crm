import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { DealsBoard, type DealRow } from '../../../../components/crm/DealsBoard';
import { createDealAction } from './actions';
import { ActionForm } from '../../../../components/ui/ActionForm';
import { Field } from '../../../../components/ui/Field';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function DealsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const [{ data, error }, { data: accounts, error: accountsError }, query] = await Promise.all([
    sb.from('deals').select('id, title, amount, currency, stage, win_probability, expected_close_date, lost_reason').eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(200),
    sb.from('accounts').select('id, name').eq('organization_id', s.organizationId).order('name').limit(500),
    searchParams,
  ]);
  return <div className="stack">
    <PageHeader title="Deals" description={data?.length === 200 ? "Totals cover the latest 200 visible deals." : undefined} actions={<><a href="/api/export/deals" className="btn">Export</a>
      <FormDialog label="New deal" title="New deal" openOnLoad={query.new === '1'}>
        <ActionForm action={createDealAction} submit="Create deal" resetOnSuccess>
          <Field id="deal-title" name="title" label="Deal name" required maxLength={140} />
          <div className="form-grid">
            <Field id="deal-amount" name="amount" type="number" min={0} max="999999999999.99" step="0.01" label="Amount" />
            <div className="field"><label htmlFor="deal-currency">Currency</label><select id="deal-currency" name="currency" className="input" defaultValue="INR"><option>INR</option><option>USD</option><option>EUR</option></select></div>
            <div className="field"><label htmlFor="deal-stage">Stage</label><select id="deal-stage" name="stage" className="input" defaultValue="Qualification"><option value="Qualification">Qualification (20%)</option><option value="Discovery">Discovery (40%)</option><option value="Proposal">Proposal (60%)</option><option value="Negotiation">Negotiation (80%)</option><option value="Closed Won">Closed Won (100%)</option></select></div>
            <Field id="deal-close" name="expected_close_date" type="date" label="Expected close" />
          </div>
          <div className="field"><label htmlFor="deal-account">Account</label><select id="deal-account" name="account_id" className="input" defaultValue="" disabled={!!accountsError}><option value="">No account</option>{(accounts ?? []).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            {accountsError && <span className="hint">Accounts could not be loaded. You can link one from the deal later.</span>}</div>
        </ActionForm>
      </FormDialog></>} />
    {error ? <Notice title="Deals could not be loaded">Refresh the page. If this continues, check your workspace access.</Notice> : <DealsBoard deals={(data ?? []) as DealRow[]} />}
  </div>;
}
