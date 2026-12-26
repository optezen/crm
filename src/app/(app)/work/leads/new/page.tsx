import { notFound } from 'next/navigation';
import { getCrmContext, leadsModuleActive } from '../../../../../lib/crm/context';
import { isManager, listMembers, listOwnFields } from '../../../../../lib/crm/service';
import { canBuild } from '../../../../../lib/workspace/resolve';
import { LeadForm } from '../../../../../components/crm/LeadForm';
import { LeadFields } from '../LeadFields';
import { createLeadAction } from '../actions';

export const metadata = { title: 'Create lead' };

export default async function NewLead({ searchParams }: { searchParams: Promise<{ stage?: string | string[] }> }) {
  const { stage } = await searchParams;
  const ctx = await getCrmContext(); if (!ctx || !(await leadsModuleActive())) notFound();
  const [mem, own] = await Promise.all([listMembers(ctx), listOwnFields(ctx)]);
  return <LeadForm action={createLeadAction} editFields={canBuild(ctx.role)}>
    <p className="hint">A contact with the same phone or email is reused, not duplicated.</p>
    <LeadFields stage={typeof stage === 'string' ? stage : undefined} stages={ctx.stages} members={mem.ok ? mem.value : []} userId={ctx.userId} manager={isManager(ctx.role)} own={own} currency={ctx.currency} />
  </LeadForm>;
}
