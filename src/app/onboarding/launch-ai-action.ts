'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { supabaseConfigured, supabaseServer } from '../../lib/supabase/server';
import { getWorkspaceState } from '../../lib/workspace/service';
import { validateAutomation } from '../../lib/automation/validate';
import type { AiWorkspacePlan } from '../api/onboarding/ai-architect/route';

async function provisionBlueprintAndWorkflows(
  sb: Awaited<ReturnType<typeof supabaseServer>>,
  orgId: string,
  plan: AiWorkspacePlan,
  enableImmediately: boolean,
): Promise<{ blueprintCreated: boolean; workflowsCreated: number; warnings: string[] }> {
  const warnings: string[] = [];
  let blueprintCreated = false;
  let workflowsCreated = 0;

  // 1. Save & publish Process Blueprint for Leads
  if (plan.blueprint?.states?.length >= 2 && plan.blueprint?.transitions?.length >= 1) {
    const { data: bpId, error: bpErr } = await sb.rpc('blueprint_save_draft', {
      p_org: orgId,
      p_blueprint: null,
      p_name: `${plan.businessName} Blueprint`,
      p_module_key: 'leads',
      p_stage_field: 'stage',
      p_definition: plan.blueprint,
      p_layout: {},
    });
    if (bpErr || !bpId) {
      warnings.push(`Blueprint draft: ${bpErr?.message ?? 'skipped'}`);
    } else {
      const { error: pubErr } = await sb.rpc('blueprint_publish', {
        p_org: orgId,
        p_blueprint: bpId,
        p_enable: enableImmediately,
      });
      if (pubErr) warnings.push(`Blueprint publish: ${pubErr.message}`);
      else blueprintCreated = true;
    }
  }

  // 2. Save & publish every AI-generated Automation Workflow
  for (const wf of plan.automations ?? []) {
    const check = validateAutomation(wf.definition);
    if (!check.ok) {
      warnings.push(`Workflow "${wf.name}" skipped: ${check.error}`);
      continue;
    }
    const { data: wfId, error: wfErr } = await sb.rpc('automation_save_draft', {
      p_org: orgId,
      p_workflow: null,
      p_name: wf.name.slice(0, 80),
      p_definition: check.value,
    });
    if (wfErr || !wfId) {
      warnings.push(`Workflow "${wf.name}": ${wfErr?.message ?? 'skipped'}`);
      continue;
    }
    const { error: pubErr } = await sb.rpc('automation_publish', {
      p_org: orgId,
      p_workflow: wfId,
      p_enable: enableImmediately,
    });
    if (pubErr) warnings.push(`Publish "${wf.name}": ${pubErr.message}`);
    else workflowsCreated += 1;
  }

  return { blueprintCreated, workflowsCreated, warnings };
}

/**
 * Full zero-touch enterprise onboarding:
 * Creates the organization, custom modules, pipeline stages, LIVE Process Blueprint,
 * and LIVE Automation Workflows before the user even enters /work.
 */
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

  await provisionBlueprintAndWorkflows(sb, orgId as string, plan, true);
  redirect('/work');
}

/**
 * Allows an existing signed-in workspace owner/admin (e.g. via /onboarding?preview=1)
 * to install the AI-generated Blueprint and Workflows directly into their current workspace.
 */
export async function applyAiPlanToCurrentOrgAction(input: {
  plan: AiWorkspacePlan;
}): Promise<{ ok: true; blueprintCreated: boolean; workflowsCreated: number; warnings: string[] } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Sign in to an active workspace first.' };
  if (s.role !== 'owner' && s.role !== 'admin') return { ok: false, error: 'Only workspace owners and admins can apply an AI architecture.' };

  const sb = await supabaseServer();
  // Map blueprint states to the current org's live pipeline stages so blueprint_save_draft always validates
  const liveStages = s.config.pipeline.stages;
  const remappedPlan: AiWorkspacePlan = {
    ...input.plan,
    blueprint: {
      ...input.plan.blueprint,
      states: liveStages,
      transitions: input.plan.blueprint.transitions
        .filter((t) => liveStages.includes(t.to) && (t.common || (t.from && liveStages.includes(t.from))))
        .slice(0, 20),
      slas: (input.plan.blueprint.slas ?? []).filter((sl) => liveStages.includes(sl.state)),
    },
  };

  const result = await provisionBlueprintAndWorkflows(sb, s.organizationId, remappedPlan, true);
  revalidatePath('/automations');
  revalidatePath('/builder/blueprints');
  revalidatePath('/work');
  return { ok: true, ...result };
}
