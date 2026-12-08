import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Card } from '../../../../components/ui/Card';
import { createAccountAction } from './actions';

export default async function AccountsPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data } = await sb
    .from('accounts')
    .select('id, name, industry, website, phone, created_at')
    .eq('organization_id', s.organizationId)
    .order('created_at', { ascending: false })
    .limit(100);

  const accounts = (data ?? []) as { id: string; name: string; industry: string | null; website: string | null; phone: string | null; created_at: string }[];

  return (
    <div className="stack">
      <div className="top">
        <div>
          <span className="eyebrow">Work Mode · Companies</span>
          <h1>Accounts ({accounts.length})</h1>
          <p className="muted">Track companies and organizations linked to your contacts and deals.</p>
        </div>
      </div>

      <Card title="+ Add Account">
        <form action={createAccountAction} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input name="name" className="input" placeholder="Company name *" required style={{ flex: 2, minWidth: 180 }} />
          <input name="industry" className="input" placeholder="Industry (e.g. SaaS)" style={{ flex: 1, minWidth: 140 }} />
          <input name="website" className="input" placeholder="Website" style={{ flex: 1, minWidth: 150 }} />
          <input name="phone" className="input" placeholder="Phone" style={{ flex: 1, minWidth: 130 }} />
          <button type="submit" className="btn primary">Create Account</button>
        </form>
      </Card>

      {accounts.length > 0 && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--line, #e2e8f0)' }}>
                <th style={{ padding: '10px 14px' }}>Company</th>
                <th style={{ padding: '10px 14px' }}>Industry</th>
                <th style={{ padding: '10px 14px' }}>Website</th>
                <th style={{ padding: '10px 14px' }}>Phone</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} style={{ borderBottom: '1px solid var(--line, #f1f5f9)' }}>
                  <td style={{ padding: '10px 14px', fontWeight: 600 }}>{a.name}</td>
                  <td style={{ padding: '10px 14px' }}>{a.industry || '—'}</td>
                  <td style={{ padding: '10px 14px' }}>{a.website || '—'}</td>
                  <td style={{ padding: '10px 14px' }}>{a.phone || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
