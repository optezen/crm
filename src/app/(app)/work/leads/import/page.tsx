import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../../lib/crm/context';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { ImportLeads } from '../../../../../components/crm/ImportLeads';

export const maxDuration = 60;
export default async function ImportLeadsPage() {
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  return <div className="stack narrow">
    <PageHeader title="Import leads" back={{ href: '/work/leads', label: 'Leads' }} description="Bring leads from a CSV file or a Google Sheet. Each row becomes a lead. Contacts that already exist are reused." />
    <ImportLeads />
    <div className="stack" style={{ gap: 8 }}>
      <span>Start from the <a href="/leads-template.csv" download>template file</a>.</span>
      <details><summary>What should the file contain?</summary>
        <ul className="stack" style={{ gap: 6, margin: '8px 0 0', paddingLeft: 18 }}>
          <li><strong>Name</strong> is required. Everything else is optional. Columns the CRM does not know, such as revenue, can be kept in the lead's notes.</li>
          <li>A status that is not one of your stages is kept in the notes, and the lead starts in {ctx.stages[0]}.</li>
          <li>Source: walk_in, phone, website, whatsapp, referral, meta_ads or other.</li>
          <li>Stage (blank = {ctx.stages[0]}): {ctx.stages.join(', ')}.</li>
          <li>From Excel, use File, Save As, then <strong>CSV UTF-8</strong>.</li></ul></details>
    </div>
  </div>;
}
