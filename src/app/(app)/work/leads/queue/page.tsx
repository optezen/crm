import Link from 'next/link';
import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { CallingQueue, type QueueLead } from '../../../../../components/crm/CallingQueue';

export default async function CallingQueuePage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data } = await sb.rpc('lead_queue_next', { p_org: s.organizationId, p_stage: null, p_limit: 50 });
  const leads = (Array.isArray(data) ? data : []) as QueueLead[];

  return (
    <div className="stack">
      <div className="top">
        <div>
          <span className="eyebrow">High-Volume Sales · Power Dialer</span>
          <h1>Power Calling Queue</h1>
          <p className="muted">
            Work through thousands of leads one-by-one, prioritized by Lead Score and call attempts. Every click logs the call, moves stage, and triggers delayed workflows.
          </p>
        </div>
        <Link href="/work/leads" className="btn">← Back to Leads List</Link>
      </div>
      <CallingQueue initialLeads={leads} />
    </div>
  );
}
