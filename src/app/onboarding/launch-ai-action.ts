'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { supabaseConfigured, supabaseServer } from '../../lib/supabase/server';
import { getWorkspaceState, ORG_COOKIE } from '../../lib/workspace/service';
import { validateConfig } from '../../lib/workspace/schema';
import { starterDashboard } from '../../lib/workspace/first-dashboard';
import { validateAutomation } from '../../lib/automation/validate';
import { LEAD_FIELD_SETS } from '../../lib/crm/lead-details';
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
      p_name: `${plan.businessName} Blueprint`.slice(0, 80),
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
 * Creates the organization, custom modules, operations modules (appointments/billing/inventory),
 * pipeline stages, LIVE Process Blueprint, LIVE Automation Workflows, and a Starter Dashboard
 * before the user enters /work.
 */
export async function launchAiWorkspaceAction(input: {
  plan: AiWorkspacePlan;
  paragraph: string;
  /** Key of a ready-made set of lead fields the person left ticked. */
  leadFieldSet?: string;
}): Promise<{ ok: false; error: string }> {
  if (!supabaseConfigured()) return { ok: false, error: 'Supabase is not configured.' };
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) redirect('/login?next=/onboarding');

  const { plan, paragraph } = input;
  const businessName = (plan.businessName || '').trim().slice(0, 80);
  if (businessName.length < 2) {
    return { ok: false, error: 'Enter a business name of at least 2 characters.' };
  }

  const rawDefinition = {
    schemaVersion: 1 as const,
    businessName,
    description: paragraph.trim().slice(0, 1000) || undefined,
    modules: [
      { key: 'overview', label: 'Overview', status: 'active' as const },
      { key: 'leads', label: 'Leads', status: 'active' as const },
      ...(plan.customModules ?? []).map((m) => ({ key: m.key, label: m.label, status: 'active' as const })),
    ],
    pipeline: { stages: plan.pipelineStages },
    objects: (plan.customModules ?? []).map((m) => ({
      key: m.key,
      label: m.label,
      fields: m.fields,
    })),
    ...(plan.operations && Object.keys(plan.operations).length > 0 ? { operations: plan.operations } : {}),
  };

  const validated = validateConfig(rawDefinition);
  if (!validated.ok) {
    return { ok: false, error: validated.errors[0] || 'Workspace configuration is invalid.' };
  }
  const config = validated.value;

  const { data: orgId, error } = await sb.rpc('create_workspace', {
    p_name: config.businessName,
    p_description: config.description ?? null,
    p_preset: null,
    p_definition: config,
  });
  if (error || !orgId) {
    return { ok: false, error: error?.message || 'Could not create workspace.' };
  }

  const id = String(orgId);
  (await cookies()).set(ORG_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
  });

  // Remap blueprint states to the validated stages before provisioning
  const syncedPlan: AiWorkspacePlan = {
    ...plan,
    businessName: config.businessName,
    pipelineStages: config.pipeline.stages,
    blueprint: {
      ...plan.blueprint,
      states: config.pipeline.stages,
      transitions: (plan.blueprint?.transitions ?? []).filter(
        (t) => config.pipeline.stages.includes(t.to) && (t.common || (t.from && config.pipeline.stages.includes(t.from))),
      ),
      slas: (plan.blueprint?.slas ?? []).filter((sl) => config.pipeline.stages.includes(sl.state)),
    },
  };

  const fieldSet = LEAD_FIELD_SETS.find((s) => s.key === input.leadFieldSet);
  const [, , fields] = await Promise.all([
    provisionBlueprintAndWorkflows(sb, id, syncedPlan, true),
    sb.rpc('dashboard_save', { p_org: id, ...starterDashboard(config) }),
    fieldSet ? sb.rpc('lead_fields_save', { p_org: id, p_fields: fieldSet.fields }) : null,
  ]);

  revalidatePath('/work');
  // the business exists by now, so a set that could not be added is reported rather than stopping the launch
  redirect(fieldSet && fields?.error ? '/work?setup_incomplete=lead-fields' : '/work');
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
