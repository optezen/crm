import { Notice } from '../../../../components/ui/Notice';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { LeadFieldsEditor } from '../../../../components/crm/LeadFieldsEditor';
import { getCrmContext } from '../../../../lib/crm/context';
import { listOwnFields } from '../../../../lib/crm/service';
import { canBuild } from '../../../../lib/workspace/resolve';
import { saveLeadFields } from './actions';

export const metadata = { title: 'Lead fields' };

export default async function LeadFieldsPage() {
  const ctx = await getCrmContext(); if (!ctx) return null;
  if (!canBuild(ctx.role)) return <Notice title="Settings are limited to owners and admins">Ask an owner or admin to change the lead fields.</Notice>;
  return <div className="stack form-page">
    <PageHeader title="Lead fields" description="Your own questions on the lead form. Name, phone, email, company and address are always there." back={{ href: '/builder/home', label: 'Settings' }} />
    <LeadFieldsEditor initial={await listOwnFields(ctx)} save={saveLeadFields} />
  </div>;
}
