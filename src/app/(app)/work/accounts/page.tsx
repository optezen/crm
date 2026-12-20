import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Card } from '../../../../components/ui/Card';
import { createAccountAction } from './actions';
import { ActionForm } from '../../../../components/ui/ActionForm';
import { Field } from '../../../../components/ui/Field';

export default async function AccountsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data, error } = await sb.from('accounts')
    .select('id, name, industry, website, phone, created_at')
    .eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(100);
  const accounts = data ?? [];

  return (
    <div className="stack">
      <div className="top"><div>
        <span className="eyebrow">Work Mode · Companies</span>
        <h1>Accounts ({error ? '—' : accounts.length})</h1>
        <p className="muted">Company records created directly or when a qualified lead is converted.</p>
      </div></div>

      <Card title="+ Add Account" description="Keep company details and notes with the deals linked to the account.">
        <ActionForm action={createAccountAction} submit="Create Account" className="stack" resetOnSuccess>
          <div className="form-grid">
            <Field id="account-name" name="name" label="Company name" required maxLength={120} />
            <Field id="account-industry" name="industry" label="Industry" maxLength={80} />
            <Field id="account-website" name="website" label="Website" maxLength={200} />
            <Field id="account-phone" name="phone" label="Phone" type="tel" maxLength={40} />
            <div className="field wide"><label htmlFor="account-notes">Notes</label><textarea id="account-notes" name="notes" className="input" maxLength={2000} rows={3} /></div>
          </div>
        </ActionForm>
      </Card>

      {error ? <Card title="Accounts could not be loaded"><p className="err" role="alert">Refresh the page. If this continues, check your workspace access.</p></Card>
        : accounts.length === 0 ? <Card title="No accounts yet" description="Create an account here or convert a lead to create a company and its first deal."><p className="muted">There are no company records in this workspace yet.</p></Card>
          : <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr style={{ textAlign: 'left', borderBottom: '1px solid var(--line, #e2e8f0)' }}>
                <th style={{ padding: '10px 14px' }}>Company</th><th style={{ padding: '10px 14px' }}>Industry</th>
                <th style={{ padding: '10px 14px' }}>Website</th><th style={{ padding: '10px 14px' }}>Phone</th>
              </tr></thead>
              <tbody>{accounts.map(a => <tr key={a.id} style={{ borderBottom: '1px solid var(--line, #f1f5f9)' }}>
                <td style={{ padding: '10px 14px', fontWeight: 600 }}><Link href={`/work/accounts/${a.id}`}>{a.name}</Link></td>
                <td style={{ padding: '10px 14px' }}>{a.industry || '—'}</td>
                <td style={{ padding: '10px 14px' }}>{a.website || '—'}</td>
                <td style={{ padding: '10px 14px' }}>{a.phone || '—'}</td>
              </tr>)}</tbody>
            </table>
          </div>}
    </div>
  );
}
