import { PageHeader } from '../../../../../components/ui/PageHeader';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { CallingQueue, type QueueLead } from '../../../../../components/crm/CallingQueue';

export default async function CallingQueuePage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data } = await sb.rpc('lead_queue_next', { p_org: s.organizationId, p_stage: null, p_limit: 50 });
  const leads = (Array.isArray(data) ? data : []) as QueueLead[];

  return <div className="stack">
    <PageHeader title="Call list" description="Call the person, then tap what happened. The next person comes up by itself." />
    <CallingQueue initialLeads={leads} />
  </div>;
}
