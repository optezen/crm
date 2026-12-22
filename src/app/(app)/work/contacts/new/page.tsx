import { getCrmContext } from '../../../../../lib/crm/context';
import { listMembers } from '../../../../../lib/crm/service';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Field } from '../../../../../components/ui/Field';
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
    <div className="stack">
      <PageHeader title="New contact" back={{ href: '/work/contacts', label: 'Contacts' }} />
      <section className="card form-page">
        <ActionForm action={createContactAction} submit="Save contact">
          <h2>Who is it?</h2>
          <div className="form-grid">
            <Field id="fullName" name="fullName" label="Full name" required maxLength={120} />
            <Field id="phone" name="phone" type="tel" label="Phone" maxLength={30} />
            <Field id="email" name="email" type="email" label="Email" maxLength={160} />
            <div className="field"><label htmlFor="accountId">Account</label><select id="accountId" className="input" name="accountId" defaultValue=""><option value="">No account</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
            {manager && <div className="field"><label htmlFor="ownerId">Owner</label><select id="ownerId" className="input" name="ownerId" defaultValue={ctx.userId}>{members.map(m => <option key={m.userId} value={m.userId}>{m.userId === ctx.userId ? `Me (${m.email})` : m.email}</option>)}</select></div>}
          </div>
          <details className="ld-more"><summary>Add more details</summary>
            <div className="stack">
              <div className="form-grid">
                <Field id="title" name="title" label="Job title" maxLength={120} />
                <Field id="secondaryPhone" name="secondaryPhone" type="tel" label="Second phone" maxLength={30} />
                <Field id="leadSource" name="leadSource" label="Source" maxLength={60} placeholder="For example Website" />
                <Field id="mailingCity" name="mailingCity" label="City" maxLength={120} />
                <Field id="mailingCountry" name="mailingCountry" label="Country" maxLength={120} />
                <Field id="tags" name="tags" label="Tags, separated by commas" />
              </div>
              <div className="field"><label htmlFor="notes">Notes</label><textarea id="notes" className="input" name="notes" rows={3} maxLength={4000} /></div>
            </div>
          </details>
        </ActionForm>
      </section>
    </div>
  );
}
