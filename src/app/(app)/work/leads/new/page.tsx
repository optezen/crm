import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../../lib/crm/context';
import { isManager, listMembers } from '../../../../../lib/crm/service';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import { ActionForm } from '../../../../../components/ui/ActionForm';
import { Card } from '../../../../../components/ui/Card';
import { LeadFields } from '../LeadFields';
import { createLeadAction } from '../actions';

export default async function NewLead({ searchParams }: { searchParams: Promise<{ stage?: string | string[] }> }) {
  const { stage } = await searchParams;
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  const mem = await listMembers(ctx);
  return <div className="stack narrow">
    <PageHeader title="New lead" back={{ href: '/work/leads', label: 'Leads' }} description="A contact with the same phone or email is reused, not duplicated." />
    <Card title="">
      <ActionForm action={createLeadAction} submit="Create lead">
        <LeadFields stage={typeof stage === 'string' ? stage : undefined} stages={ctx.stages} members={mem.ok ? mem.value : []} userId={ctx.userId} manager={isManager(ctx.role)} />
      </ActionForm>
    </Card>
  </div>;
}
