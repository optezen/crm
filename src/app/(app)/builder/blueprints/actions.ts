'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import type { BlueprintDefinition } from '../../../../lib/blueprints/types';
import { validateBlueprint } from '../../../../lib/blueprints/validate';

export async function saveBlueprintAction(input: {
  blueprintId: string | null;
  name: string;
  moduleKey: string;
  stageField: string;
  definition: BlueprintDefinition;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  if (s.role !== 'owner' && s.role !== 'admin') return { ok: false, error: 'Only owners and admins can edit blueprints.' };

  const check = validateBlueprint(input.definition);
  if (!check.ok) return { ok: false, error: check.errors[0] };

  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('blueprint_save_draft', {
    p_org: s.organizationId,
    p_blueprint: input.blueprintId,
    p_name: input.name,
    p_module_key: input.moduleKey,
    p_stage_field: input.stageField,
    p_definition: input.definition,
    p_layout: {},
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/builder/blueprints');
  revalidatePath(`/builder/blueprints/${data}`);
  return { ok: true, id: String(data) };
}

export async function publishBlueprintAction(
  blueprintId: string,
  enable = true,
): Promise<{ ok: true; version: number } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('blueprint_publish', {
    p_org: s.organizationId,
    p_blueprint: blueprintId,
    p_enable: enable,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/builder/blueprints');
  revalidatePath(`/builder/blueprints/${blueprintId}`);
  revalidatePath('/work/leads');
  return { ok: true, version: Number(data) };
}

export async function toggleBlueprintAction(
  blueprintId: string,
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { error } = await sb.rpc('blueprint_set_enabled', {
    p_org: s.organizationId,
    p_blueprint: blueprintId,
    p_enabled: enabled,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/builder/blueprints');
  revalidatePath(`/builder/blueprints/${blueprintId}`);
  return { ok: true };
}

export async function executeBlueprintTransitionAction(input: {
  blueprintId: string;
  recordId: string;
  transitionId: string;
  fields?: Record<string, string>;
  note?: string;
  checklist?: string[];
}): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('blueprint_execute_transition', {
    p_org: s.organizationId,
    p_blueprint: input.blueprintId,
    p_record_id: input.recordId,
    p_transition_id: input.transitionId,
    p_input: {
      fields: input.fields ?? {},
      note: input.note ?? '',
      checklist: input.checklist ?? [],
    },
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/work/leads');
  revalidatePath(`/work/leads/${input.recordId}`);
  return { ok: true, to: (data as { to?: string })?.to ?? '' };
}
