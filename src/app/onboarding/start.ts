'use server';

import { redirect } from 'next/navigation';
import { providerFor } from '../../lib/ai/anthropic';
import { supabaseServer } from '../../lib/supabase/server';
import { createWorkspace, getWorkspaceState } from '../../lib/workspace/service';
import { localSetup, starterDashboard, suggestSetup } from '../../lib/workspace/first-dashboard';

export async function startDashboard(_: string, form: FormData): Promise<string> {
  const description = String(form.get('description') ?? '').trim();
  if (!description || description.length > 1000) return 'Describe your business in up to 1,000 characters.';
  const state = await getWorkspaceState();
  if (state.status === 'ready') redirect('/work');
  if (state.status !== 'no-organization') return 'Sign in again to continue.';
  const db = await supabaseServer();
  let config = localSetup(description);
  const provider = providerFor();
  if (provider) {
    const { data: gate } = await db.rpc('ai_onboarding_reserve', { p_daily_calls: 30 });
    if (gate?.allowed && gate.id) {
      let usage = { inputTokens: 0, outputTokens: 0 };
      let success = false;
      try {
        const suggestion = await suggestSetup(provider, description, config);
        usage = suggestion.usage;
        if (suggestion.config) {
          config = suggestion.config;
          success = true;
        }
      } catch {
        // Keep the local setup if the provider times out or returns invalid data.
      } finally {
        await db.rpc('ai_onboarding_settle', { p_id: gate.id, p_in: usage.inputTokens, p_out: usage.outputTokens, p_status: success ? 'ok' : 'error' });
      }
    }
  }
  const result = await createWorkspace({ name: config.businessName, description, choice: { kind: 'draft', definition: config } });
  if (!result.ok) return result.error;
  const { data, error } = await db.rpc('dashboard_save', { p_org: result.organizationId, ...starterDashboard(config) });
  if (error || !data?.id) redirect('/work?setup_incomplete=dashboard');
  redirect('/dashboards/' + data.id);
}
