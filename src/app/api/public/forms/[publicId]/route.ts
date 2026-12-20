import { handleHostedSubmission } from '../../../../../lib/integrations/hosted-form';
import { anonClient, supabaseReady } from '../../../../../lib/integrations/anon';

export const dynamic = 'force-dynamic';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

// Public (no session), but gated: same-origin only, Turnstile, honeypot, rate limits, and the database itself requires the gateway secret. No CORS headers on purpose.
export async function POST(req: Request, { params }: { params: Promise<{ publicId: string }> }) {
  if (!supabaseReady()) return json(503, { ok: false, error: 'This form is not available right now.' });
  const { publicId } = await params;
  const db = anonClient();
  return handleHostedSubmission(req, publicId, {
    siteOrigin: process.env.NEXT_PUBLIC_SITE_URL, turnstileSecret: process.env.TURNSTILE_SECRET_KEY, gatewaySecret: process.env.INTEGRATION_GATEWAY_SECRET,
    fetchFn: fetch, rpc: args => db.rpc('integration_ingest_public_form', args),
  });
}
export async function GET() { return json(405, { ok: false, error: 'Method not allowed.' }); }
