import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Card } from '../../../../components/ui/Card';
import { DealsBoard, type DealRow } from '../../../../components/crm/DealsBoard';
import { createDealAction } from './actions';
import { ActionForm } from '../../../../components/ui/ActionForm';

export default async function DealsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data, error } = await sb
    .from('deals')
    .select('id, title, amount, currency, stage, win_probability, expected_close_date, lost_reason')
    .eq('organization_id', s.organizationId)
    .order('created_at', { ascending: false })
    .limit(200);
  const { data: accounts, error: accountsError } = await sb.from('accounts')
    .select('id, name').eq('organization_id', s.organizationId).order('name').limit(500);

  const deals = (data ?? []) as DealRow[];

  return (
    <div className="stack">
      <div className="top">
        <div>
          <span className="eyebrow">Work Mode · Sales Pipeline</span>
          <h1>Deals ({error ? '—' : deals.length})</h1>
          <p className="muted">Open forecast uses the deal amount multiplied by win probability. Each currency is shown separately.{deals.length === 200 && ' Totals cover only the latest 200 deals.'}</p>
        </div>
      </div>

      <Card title="+ New Deal">
        <ActionForm action={createDealAction} submit="Create Deal" className="stack" resetOnSuccess>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input name="title" className="input" placeholder="Deal title *" required maxLength={140} style={{ flex: 2, minWidth: 180 }} />
            <input name="amount" type="number" min={0} max="999999999999.99" step="0.01" className="input" placeholder="Amount" style={{ flex: 1, minWidth: 120 }} />
            <select name="currency" className="input" aria-label="Deal currency" defaultValue="INR" style={{ flex: 1, minWidth: 95 }}>
              <option value="INR">INR ₹</option><option value="USD">USD $</option><option value="EUR">EUR €</option>
            </select>
            <select name="account_id" className="input" aria-label="Link account" defaultValue="" style={{ flex: 1, minWidth: 160 }} disabled={!!accountsError}>
              <option value="">No linked account</option>{(accounts ?? []).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select name="stage" className="input" defaultValue="Qualification" style={{ flex: 1, minWidth: 140 }}>
              <option value="Qualification">Qualification (20%)</option>
              <option value="Discovery">Discovery (40%)</option>
              <option value="Proposal">Proposal (60%)</option>
              <option value="Negotiation">Negotiation (80%)</option>
              <option value="Closed Won">Closed Won (100%)</option>
            </select>
            <input name="expected_close_date" type="date" className="input" style={{ flex: 1, minWidth: 140 }} />
          </div>
        </ActionForm>
        {accountsError && <p className="muted" role="status">Company choices could not be loaded; create the deal first and link an account from its detail page.</p>}
      </Card>

      {error ? <Card title="Deals could not be loaded"><p className="err" role="alert">Refresh the page. If this continues, check your workspace access.</p></Card>
        : <DealsBoard deals={deals} />}
    </div>
  );
}
