import Link from 'next/link';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { createAccountAction } from './actions';
import { ActionForm } from '../../../../components/ui/ActionForm';
import { Field } from '../../../../components/ui/Field';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const s = await getWorkspaceState(); if (s.status !== 'ready') return null;
  const sb = await supabaseServer(); const query = await searchParams;
  const { data, error } = await sb.from('accounts')
    .select('id, name, industry, website, phone, created_at')
    .eq('organization_id', s.organizationId).order('created_at', { ascending: false }).limit(100);
  const accounts = data ?? []; const none = <span className="muted">-</span>;

  return <div className="stack">
    <PageHeader title="Accounts" badge={!error && <span className="muted">{accounts.length} {accounts.length === 1 ? 'company' : 'companies'}</span>} actions={<FormDialog label="New account" title="New account" openOnLoad={query.new === '1'}>
      <ActionForm action={createAccountAction} submit="Create account" resetOnSuccess>
        <Field id="account-name" name="name" label="Company name" required maxLength={120} />
        <div className="form-grid"><Field id="account-industry" name="industry" label="Industry" maxLength={80} /><Field id="account-phone" name="phone" label="Phone" type="tel" maxLength={40} /></div>
        <Field id="account-website" name="website" label="Website" maxLength={200} />
        <div className="field"><label htmlFor="account-notes">Notes</label><textarea id="account-notes" name="notes" className="input" maxLength={2000} rows={3} /></div>
      </ActionForm></FormDialog>} />
    {error ? <Notice title="Accounts could not be loaded">Refresh the page. If this continues, check your workspace access.</Notice>
      : accounts.length === 0 ? <div className="card empty-state"><strong>No accounts yet</strong><p>Add a company here, or convert a lead to create one with its first deal.</p></div>
        : <div className="table-wrap" role="region" aria-label="Accounts" tabIndex={0}><table>
          <thead><tr><th scope="col">Company</th><th scope="col">Industry</th><th scope="col">Website</th><th scope="col">Phone</th></tr></thead>
          <tbody>{accounts.map(a => <tr key={a.id}><td><Link className="lt-name" href={`/work/accounts/${a.id}`}>{a.name}</Link></td><td>{a.industry || none}</td><td>{a.website || none}</td><td className="num">{a.phone || none}</td></tr>)}</tbody></table></div>}
  </div>;
}
