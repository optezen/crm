'use server';

import { redirect } from 'next/navigation';
import { supabaseConfigured, supabaseServer } from '../../lib/supabase/server';
import type { AiWorkspacePlan } from '../api/onboarding/ai-architect/route';

export async function launchAiWorkspaceAction(input: {
  plan: AiWorkspacePlan;
  paragraph: string;
}): Promise<{ ok: false; error: string }> {
  if (!supabaseConfigured()) return { ok: false, error: 'Supabase is not configured.' };
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) redirect('/login?next=/onboarding');

  const { plan, paragraph } = input;
  const definition = {
    schemaVersion: 1,
    businessName: plan.businessName,
    description: paragraph.slice(0, 1000),
    modules: [
      { key: 'overview', label: 'Overview', status: 'active' },
      { key: 'leads', label: 'Leads', status: 'active' },
      ...plan.customModules.map((m) => ({ key: m.key, label: m.label, status: 'active' })),
    ],
    pipeline: { stages: plan.pipelineStages },
    objects: plan.customModules.map((m) => ({
      key: m.key,
      label: m.label,
      fields: m.fields,
    })),
  };

  const { data: orgId, error } = await sb.rpc('create_workspace', {
    p_name: plan.businessName,
    p_description: paragraph.slice(0, 1000),
    p_preset: null,
    p_definition: definition,
  });
  if (error || !orgId) {
    return { ok: false, error: error?.message || 'Could not create workspace.' };
  }

  // Also save and publish the AI-generated Process Blueprint for Leads
  if (plan.blueprint?.states?.length >= 2 && plan.blueprint?.transitions?.length >= 1) {
    const { data: bpId } = await sb.rpc('blueprint_save_draft', {
      p_org: orgId,
      p_blueprint: null,
      p_name: `${plan.businessName} Blueprint`,
      p_module_key: 'leads',
      p_stage_field: 'stage',
      p_definition: plan.blueprint,
      p_layout: {},
    });
    if (bpId) {
      await sb.rpc('blueprint_publish', { p_org: orgId, p_blueprint: bpId, p_enable: true });
    }
  }

  redirect('/work');
}
