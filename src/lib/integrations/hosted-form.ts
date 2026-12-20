// Hosted lead form: the public page /f/<public id> (usually shown in an iframe on a business's website) posts here.
// A browser cannot hold a secret, so this route is the gate. In order, and failing closed at every step:
//   1. the platform is configured (Turnstile secret, gateway secret, site origin) - otherwise 503, never "open"
//   2. Origin is exactly this app (browsers always send it on a fetch POST; it stops other sites posting from a visitor's browser)
//   3. JSON, small, an object
//   4. honeypot field empty (bots fill it; they get a fake success so they do not adapt)
//   5. Cloudflare Turnstile verified server-side
//   6. only then the database, with the GATEWAY secret (the anon key is public, so the database refuses anyone without it)
// The visitor's address is only used to build a keyed hash for rate limiting; it is never stored or logged.
import { createHmac } from 'node:crypto';

export const MAX_PUBLIC_BODY_BYTES = 8000;
export type PublicRpc = (args: { p_public_id: string; p_gateway_secret: string; p_payload: Record<string, string>; p_idem: string; p_meta: Record<string, string>; p_client_key: string }) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
export type HostedDeps = { siteOrigin?: string; turnstileSecret?: string; gatewaySecret?: string; fetchFn: typeof fetch; rpc: PublicRpc };
/** The only fields a visitor can send; the database applies the same list and the length limits again. */
export const PUBLIC_FIELDS = ['name', 'email', 'phone', 'message', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid', 'page_url'] as const;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...headers } });

/** Keyed hash of the visitor's address: lets the database count attempts without ever holding the address. */
export function clientKey(req: Request, gatewaySecret: string): string {
  const ip = req.headers.get('x-real-ip')?.trim() || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  return createHmac('sha256', gatewaySecret).update('hosted-form:' + ip.slice(0, 64)).digest('hex');
}

/** Cloudflare Turnstile server-side check. `null` = Cloudflare could not be reached (retryable), otherwise whether the token is valid. */
export async function verifyTurnstile(token: string, secret: string, fetchFn: typeof fetch): Promise<boolean | null> {
  try {
    const res = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json() as { success?: boolean }).success === true;
  } catch { return null; }
}

export async function handleHostedSubmission(req: Request, publicId: string, d: HostedDeps): Promise<Response> {
  if (!d.siteOrigin || !d.turnstileSecret || !d.gatewaySecret) return json(503, { ok: false, error: 'This form is not available right now.' });
  let origin: string; try { origin = new URL(d.siteOrigin).origin; } catch { return json(503, { ok: false, error: 'This form is not available right now.' }); }
  if (req.headers.get('origin') !== origin) return json(403, { ok: false, error: 'This request is not allowed.' });
  if (!/^[a-z0-9]{16}$/.test(publicId)) return json(404, { ok: false, error: 'This form is not available.' });
  if ((req.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase() !== 'application/json') return json(415, { ok: false, error: 'Unsupported request.' });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PUBLIC_BODY_BYTES) return json(413, { ok: false, error: 'The submission is too large.' });
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_PUBLIC_BODY_BYTES) return json(413, { ok: false, error: 'The submission is too large.' });
  let body: unknown; try { body = JSON.parse(raw); } catch { return json(400, { ok: false, error: 'The submission was not understood.' }); }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return json(400, { ok: false, error: 'The submission was not understood.' });
  const b = body as Record<string, unknown>;

  if (typeof b.company_website === 'string' && b.company_website !== '') return json(200, { ok: true }); // honeypot: bots see success, nothing is stored

  const token = b.cf_token, sid = b.submission_id;
  if (typeof token !== 'string' || token.length < 1 || token.length > 2048) return json(400, { ok: false, error: 'Please complete the security check.' });
  if (typeof sid !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(sid)) return json(400, { ok: false, error: 'The submission was not understood.' });
  const human = await verifyTurnstile(token, d.turnstileSecret, d.fetchFn);
  if (human === null) return json(503, { ok: false, error: 'The security check could not be completed. Please try again.' }, { 'retry-after': '10' });
  if (!human) return json(400, { ok: false, code: 'captcha', error: 'The security check failed. Please try again.' });

  const payload: Record<string, string> = {};
  for (const k of PUBLIC_FIELDS) if (typeof b[k] === 'string') payload[k] = (b[k] as string).slice(0, 2000);
  const meta: Record<string, string> = {};
  const ua = req.headers.get('user-agent'); if (ua) meta.user_agent = ua.slice(0, 300);
  if (payload.page_url) meta.page_url = payload.page_url.slice(0, 500);

  const { data, error } = await d.rpc({ p_public_id: publicId, p_gateway_secret: d.gatewaySecret, p_payload: payload, p_idem: sid, p_meta: meta, p_client_key: clientKey(req, d.gatewaySecret) });
  if (error) return json(503, { ok: false, error: 'Something went wrong. Please try again.' }, { 'retry-after': '30' });
  const r = data as { status?: string; reason?: string };
  switch (r?.status) {
    case 'created': case 'duplicate': return json(200, { ok: true }); // the lead id is never returned to the public
    case 'rejected': return json(422, { ok: false, error: r.reason ?? 'Please enter a valid phone number or email address.' });
    case 'rate_limited': return json(429, { ok: false, error: r.reason ?? 'Too many submissions. Please try again in a minute.' }, { 'retry-after': '60' });
    case 'unavailable': return json(404, { ok: false, error: 'This form is not available.' });
    default: return json(503, { ok: false, error: 'This form is not available right now.' }); // includes "unauthorized" (gateway secret not registered): an operator problem, not the visitor's
  }
}
