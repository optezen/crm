import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../../lib/crm/context';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { importLeadsAction } from '../actions';

export const maxDuration = 60;
export default async function ImportLeads() {
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  return <div className="stack narrow">
    <PageHeader title="Import leads" back={{ href: '/work/leads', label: 'Leads' }} description="Each row of a CSV file becomes a lead. Contacts that already exist are reused." />
    <ActionForm action={importLeadsAction} submit="Import leads" resetOnSuccess>
      <label className="imp-drop"><strong>Choose your CSV file</strong><span className="muted">Up to 500 leads, 2 MB</span><input type="file" name="file" accept=".csv,text/csv" required /></label>
    </ActionForm>
    <div className="stack" style={{ gap: 8 }}>
      <span>Start from the <a href="/leads-template.csv" download>template file</a>.</span>
      <details><summary>What should the file contain?</summary>
        <ul className="stack" style={{ gap: 6, margin: '8px 0 0', paddingLeft: 18 }}>
          <li><strong>Name</strong> is required. Phone, Email, Source, Stage and Notes are optional; other columns are ignored.</li>
          <li>Source: walk_in, phone, website, whatsapp, referral, meta_ads or other.</li>
          <li>Stage (blank = {ctx.stages[0]}): {ctx.stages.join(', ')}.</li>
          <li>From Excel, use File, Save As, then <strong>CSV UTF-8</strong>.</li></ul></details>
    </div>
  </div>;
}
