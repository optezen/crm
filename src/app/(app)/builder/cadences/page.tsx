import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { CadenceStudio } from '../../../../components/studio/CadenceStudio';
import type { CadenceStep } from './actions';
import { PageHeader } from '../../../../components/ui/PageHeader';

export default async function CadencesPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();
  const { data } = await sb
    .from('sales_cadences')
    .select('id, name, description, stop_on_stage_change, steps, enabled')
    .eq('organization_id', s.organizationId)
    .order('created_at', { ascending: false });

  const existing = (data ?? []) as { id: string; name: string; description: string | null; stop_on_stage_change: boolean; steps: CadenceStep[]; enabled: boolean }[];

  return (
    <div className="stack">
      <PageHeader title="Cadences" description="A set of calls and messages over some days. It stops when the lead moves forward." />
      <CadenceStudio existing={existing} />
    </div>
  );
}
