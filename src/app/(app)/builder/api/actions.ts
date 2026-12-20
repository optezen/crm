'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '../../../../lib/supabase/server';
import { getWorkspaceState } from '../../../../lib/workspace/service';

export async function createApiKeyAction(name: string): Promise<{ ok: true; secret: string; prefix: string } | { ok: false; error: string }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { ok: false, error: 'Workspace not ready.' };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('api_key_create', { p_org: s.organizationId, p_name: name });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/builder/api');
  const d = data as { secret: string; prefix: string };
  return { ok: true, secret: d.secret, prefix: d.prefix };
}

export async function revokeApiKeyAction(id: string) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return;
  const sb = await supabaseServer();
  await sb.rpc('api_key_revoke', { p_org: s.organizationId, p_id: id });
  revalidatePath('/builder/api');
}

export async function createWebhookAction(form: FormData) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return;
  const sb = await supabaseServer();
  await sb.rpc('webhook_create', {
    p_org: s.organizationId,
    p_name: String(form.get('name') ?? ''),
    p_url: String(form.get('url') ?? ''),
    p_events: ['lead.created', 'blueprint.transitioned', 'deal.created'],
  });
  revalidatePath('/builder/api');
}

export async function toggleWebhookAction(id: string, active: boolean) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return;
  const sb = await supabaseServer();
  await sb.rpc('webhook_toggle', { p_org: s.organizationId, p_id: id, p_active: active });
  revalidatePath('/builder/api');
}
