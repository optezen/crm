import 'server-only';
import { supabaseServer } from '../supabase/server';
import type { ScheduledWorkflowRecord } from './types';

export async function listSchedules(orgId: string): Promise<ScheduledWorkflowRecord[]> {
  const sb = await supabaseServer();
  const { data } = await sb
    .from('scheduled_workflows')
    .select('*')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false });
  return (data ?? []) as ScheduledWorkflowRecord[];
}

export async function getSchedule(orgId: string, id: string): Promise<ScheduledWorkflowRecord | null> {
  const sb = await supabaseServer();
  const { data } = await sb
    .from('scheduled_workflows')
    .select('*')
    .eq('organization_id', orgId)
    .eq('id', id)
    .maybeSingle();
  return (data as ScheduledWorkflowRecord | null) ?? null;
}
