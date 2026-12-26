import 'server-only';
import { supabaseServer } from '../supabase/server';
import type { BlueprintDefinition, BlueprintRecord, BlueprintVersionRecord } from './types';

export async function listBlueprints(orgId: string): Promise<BlueprintRecord[]> {
  const sb = await supabaseServer();
  const { data } = await sb
    .from('blueprints')
    .select('id, organization_id, name, module_key, stage_field, enabled, published_version, created_at, updated_at')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false });
  return (data ?? []) as BlueprintRecord[];
}

export async function getBlueprint(orgId: string, id: string): Promise<{
  blueprint: BlueprintRecord;
  draft: BlueprintVersionRecord | null;
  published: BlueprintVersionRecord | null;
} | null> {
  const sb = await supabaseServer();
  const { data: bp } = await sb
    .from('blueprints')
    .select('id, organization_id, name, module_key, stage_field, enabled, published_version, created_at, updated_at')
    .eq('organization_id', orgId)
    .eq('id', id)
    .maybeSingle();
  if (!bp) return null;

  const { data: versions } = await sb
    .from('blueprint_versions')
    .select('id, blueprint_id, version, status, definition, created_at, published_at')
    .eq('blueprint_id', id)
    .in('status', ['draft', 'published']);

  const list = (versions ?? []) as BlueprintVersionRecord[];
  return {
    blueprint: bp as BlueprintRecord,
    draft: list.find((v) => v.status === 'draft') ?? null,
    published: list.find((v) => v.status === 'published') ?? null,
  };
}

export async function getActiveBlueprintForModule(
  orgId: string,
  moduleKey: string,
): Promise<{ blueprint: BlueprintRecord; definition: BlueprintDefinition } | null> {
  const sb = await supabaseServer();
  const { data: bp } = await sb
    .from('blueprints')
    .select('id, organization_id, name, module_key, stage_field, enabled, published_version, created_at, updated_at')
    .eq('organization_id', orgId)
    .eq('module_key', moduleKey)
    .eq('enabled', true)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!bp || bp.published_version == null) return null;

  const { data: ver } = await sb
    .from('blueprint_versions')
    .select('definition')
    .eq('blueprint_id', bp.id)
    .eq('version', bp.published_version)
    .eq('status', 'published')
    .maybeSingle();
  if (!ver) return null;

  return { blueprint: bp as BlueprintRecord, definition: ver.definition as BlueprintDefinition };
}
