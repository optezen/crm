// Shared bits for the /api/files routes (cookie-authenticated, same-origin only).
export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin'), host = req.headers.get('host');
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

// Postgres error codes raised by the files functions → HTTP status.
export function dbError(e: { code?: string; message?: string } | null) {
  const code = e?.code;
  const status = code === '42501' ? 403 : code === '22023' ? 400 : code === '54000' ? 429 : 500;
  return json(status, { ok: false, error: status === 500 ? 'Something went wrong. Please try again.' : e?.message ?? 'Request refused.' });
}
