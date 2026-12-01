import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { StudioNav } from '../../../../components/studio/StudioNav';
import { CadenceStudio } from '../../../../components/studio/CadenceStudio';
import type { CadenceStep } from './actions';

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
      <StudioNav current="cadences" />
      <div className="top">
        <div>
          <span className="eyebrow">Optezen Builder Studio</span>
          <h1>Sales Cadences</h1>
          <p className="muted">
            Build multi-day follow-up sequences (Email, WhatsApp, Call Tasks, SMS) that auto-stop when a lead progresses — or draft one in seconds with AI.
          </p>
        </div>
      </div>
      <CadenceStudio existing={existing} />
    </div>
  );
}
