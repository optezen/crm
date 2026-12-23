import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { r2ConfigFromEnv, presignDownload } from '../../../../lib/files/r2';
import { json, sameOrigin, dbError, UUID } from '../../../../lib/files/http';

export const dynamic = 'force-dynamic';

// Open a file: RLS decides visibility, then redirect to a 5-minute signed R2 URL.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return json(404, { ok: false, error: 'File not found.' });
  const r2 = r2ConfigFromEnv();
  if (!r2) return json(503, { ok: false, error: 'File storage is not configured.' });
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return json(401, { ok: false, error: 'Please sign in again.' });
  const sb = await supabaseServer();
  const { data, error } = await sb.from('files').select('object_key, name, content_type').eq('id', id).eq('organization_id', s.organizationId).maybeSingle();
  if (error) return dbError(error);
  if (!data) return json(404, { ok: false, error: 'File not found.' });
  const url = await presignDownload(r2, data.object_key, data.name, data.content_type);
  return new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}

// Soft delete; the cron removes the object from R2 an hour later.
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json(403, { ok: false, error: 'Cross-site requests are not allowed.' });
  const { id } = await params;
  if (!UUID.test(id)) return json(404, { ok: false, error: 'File not found.' });
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return json(401, { ok: false, error: 'Please sign in again.' });
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('file_delete', { p_id: id });
  if (error) return dbError(error);
  if (!data) return json(404, { ok: false, error: 'File not found.' });
  return json(200, { ok: true });
}
