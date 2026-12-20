'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import type { ScheduleCronConfig, ScheduleKind, WorkflowBranch } from '../../../../lib/schedules/types';
import { validateSchedule } from '../../../../lib/schedules/evaluate';

export async function saveScheduleAction(input: {
  id: string | null;
  name: string;
  description?: string;
  schedule_kind: ScheduleKind;
  cron_config: ScheduleCronConfig;
  branches: WorkflowBranch[];
  enabled: boolean;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  if (s.role !== 'owner' && s.role !== 'admin') return { ok: false, error: 'Only owners and admins can manage schedules.' };

  const check = validateSchedule(input);
  if (!check.ok) return { ok: false, error: check.errors[0] };

  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('schedule_save', {
    p_org: s.organizationId,
    p_id: input.id,
    p_name: input.name,
    p_description: input.description ?? '',
    p_schedule_kind: input.schedule_kind,
    p_cron_config: input.cron_config,
    p_branches: input.branches,
    p_enabled: input.enabled,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/builder/schedules');
  revalidatePath(`/builder/schedules/${data}`);
  return { ok: true, id: String(data) };
}

export async function toggleScheduleAction(id: string, enabled: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { error } = await sb.rpc('schedule_set_enabled', { p_org: s.organizationId, p_id: id, p_enabled: enabled });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/builder/schedules');
  revalidatePath(`/builder/schedules/${id}`);
  return { ok: true };
}
