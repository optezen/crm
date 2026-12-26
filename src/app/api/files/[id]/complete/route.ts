import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { supabaseServer } from '../../../../../lib/supabase/server';
import { r2ConfigFromEnv, headObject } from '../../../../../lib/files/r2';
import { json, sameOrigin, dbError, UUID } from '../../../../../lib/files/http';

export const dynamic = 'force-dynamic';

// Step 2 of an upload: check the object really is in R2 with the promised size and type, then show it.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json(403, { ok: false, error: 'Cross-site requests are not allowed.' });
  const { id } = await params;
  if (!UUID.test(id)) return json(404, { ok: false, error: 'File not found.' });
  const r2 = r2ConfigFromEnv();
  if (!r2) return json(503, { ok: false, error: 'File storage is not configured.' });
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return json(401, { ok: false, error: 'Please sign in again.' });
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('file_pending', { p_id: id });
  if (error) return dbError(error);
  const f = (Array.isArray(data) ? data[0] : data) as { object_key: string; size_bytes: number; content_type: string } | undefined;
  if (!f) return json(404, { ok: false, error: 'File not found.' });
  const head = await headObject(r2, f.object_key).catch(() => undefined);
  if (head === undefined) return json(502, { ok: false, error: 'File storage did not answer. Please try again.' });
  if (!head) return json(409, { ok: false, error: 'The upload has not finished.' });
  if (head.size !== Number(f.size_bytes) || head.contentType !== f.content_type) return json(409, { ok: false, error: 'The uploaded file does not match.' });
  const done = await sb.rpc('file_mark_ready', { p_id: id });
  if (done.error) return dbError(done.error);
  if (!done.data) return json(404, { ok: false, error: 'File not found.' });
  return json(200, { ok: true, id });
}
