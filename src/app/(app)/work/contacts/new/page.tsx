import Link from 'next/link';
import { getCrmContext } from '../../../../../lib/crm/context';
import { listMembers } from '../../../../../lib/crm/service';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { createContactAction } from '../actions';

export default async function NewContactPage() {
  const ctx = await getCrmContext();
  if (!ctx) return null;
  const [membersRes, accountsRes] = await Promise.all([
    listMembers(ctx),
    ctx.db.from('accounts').select('id, name').eq('organization_id', ctx.organizationId).order('name').limit(200),
  ]);
  const members = membersRes.ok ? membersRes.value : [];
  const accounts = (accountsRes.data ?? []) as { id: string; name: string }[];
  const manager = ctx.role !== 'employee';

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <PageHeader title="Create Contact" actions={<Link href="/work/contacts" className="btn">Back to Contacts</Link>} />
      <div className="card">
        <ActionForm action={createContactAction} submit="Create contact">
          <div className="grid2">
            <label className="field"><span>Full name *</span><input className="input" name="fullName" required maxLength={120} placeholder="e.g. Asha Rao" /></label>
            <label className="field"><span>Title / Role</span><input className="input" name="title" maxLength={120} placeholder="e.g. Operations Director" /></label>
            <label className="field"><span>Phone</span><input className="input" name="phone" type="tel" maxLength={30} placeholder="+91 98765 43210" /></label>
            <label className="field"><span>Secondary phone</span><input className="input" name="secondaryPhone" type="tel" maxLength={30} /></label>
            <label className="field"><span>Email</span><input className="input" name="email" type="email" maxLength={160} placeholder="asha@company.com" /></label>
            <label className="field">
              <span>Account</span>
              <select className="input" name="accountId" defaultValue="">
                <option value="">None</option>
                {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Lead source</span><input className="input" name="leadSource" maxLength={60} placeholder="e.g. Website, Referral, WhatsApp" /></label>
            {manager && (
              <label className="field">
                <span>Contact owner</span>
                <select className="input" name="ownerId" defaultValue={ctx.userId}>
                  {members.map(m => <option key={m.userId} value={m.userId}>{m.email.split('@')[0]}</option>)}
                </select>
              </label>
            )}
            <label className="field"><span>Mailing city</span><input className="input" name="mailingCity" maxLength={120} /></label>
            <label className="field"><span>Mailing country</span><input className="input" name="mailingCountry" maxLength={120} /></label>
          </div>
          <label className="field"><span>Tags (comma separated)</span><input className="input" name="tags" placeholder="VIP, Paid, Repeat" /></label>
          <label className="field"><span>Notes</span><textarea className="input" name="notes" rows={3} maxLength={4000} /></label>
        </ActionForm>
      </div>
    </div>
  );
}
