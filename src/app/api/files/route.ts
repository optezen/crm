import { getWorkspaceState } from '../../../lib/workspace/service';
import { supabaseServer } from '../../../lib/supabase/server';
import { r2ConfigFromEnv, presignUpload, UPLOAD_TTL } from '../../../lib/files/r2';
import { json, sameOrigin, dbError, UUID } from '../../../lib/files/http';

export const dynamic = 'force-dynamic';

// List ready files of the active workspace, optionally of one lead/contact. RLS hides what the user may not see.
export async function GET(req: Request) {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return json(401, { ok: false, error: 'Please sign in again.' });
  const u = new URL(req.url), type = u.searchParams.get('recordType'), id = u.searchParams.get('recordId');
  if ((type || id) && (!(type === 'lead' || type === 'contact') || !id || !UUID.test(id))) return json(400, { ok: false, error: 'Invalid record.' });
  const sb = await supabaseServer();
  let q = sb.from('files').select('id, name, content_type, size_bytes, record_type, record_id, uploaded_by, ready_at').eq('organization_id', s.organizationId);
  if (type && id) q = q.eq('record_type', type).eq('record_id', id);
  const { data, error } = await q.order('ready_at', { ascending: false }).limit(200);
  if (error) return dbError(error);
  return json(200, { ok: true, files: data ?? [] });
}

// Step 1 of an upload: reserve the file row and hand back a signed PUT URL (10 min).
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { ok: false, error: 'Cross-site requests are not allowed.' });
  const r2 = r2ConfigFromEnv();
  if (!r2) return json(503, { ok: false, error: 'File storage is not configured.' });
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return json(401, { ok: false, error: 'Please sign in again.' });
  let b: { name?: unknown; contentType?: unknown; size?: unknown; recordType?: unknown; recordId?: unknown };
  try { b = await req.json(); } catch { return json(400, { ok: false, error: 'Invalid request.' }); }
  if (typeof b.name !== 'string' || typeof b.contentType !== 'string' || typeof b.size !== 'number' || !Number.isInteger(b.size)) return json(400, { ok: false, error: 'Invalid file.' });
  const recordType = b.recordType ?? null, recordId = b.recordId ?? null;
  if ((recordType !== null && recordType !== 'lead' && recordType !== 'contact') || (recordId !== null && (typeof recordId !== 'string' || !UUID.test(recordId)))) return json(400, { ok: false, error: 'Invalid record.' });
  const contentType = b.contentType.toLowerCase();
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('file_begin_upload', { p_org: s.organizationId, p_name: b.name, p_content_type: contentType, p_size: b.size, p_record_type: recordType, p_record_id: recordId });
  if (error) return dbError(error);
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; object_key: string } | undefined;
  if (!row) return json(500, { ok: false, error: 'Could not start the upload.' });
  const uploadUrl = await presignUpload(r2, row.object_key, contentType);
  return json(200, { ok: true, id: row.id, upload: { url: uploadUrl, method: 'PUT', headers: { 'content-type': contentType }, expiresIn: UPLOAD_TTL } });
}
