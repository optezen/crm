import { anonClient, supabaseReady } from '../../../../../lib/integrations/anon';
import { SLUG } from '../../../../../lib/workspace/brand';

/** A business's logo. Public because its sign-in page shows it; found only by exact address. The link carries the version, so it never goes stale. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, slug = q.get('s') ?? '', versioned = /^[0-9a-f]{12}$/.test(q.get('v') ?? '');
  const none = () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  if (!SLUG.test(slug) || !supabaseReady()) return none();
  const { data, error } = await anonClient().rpc('public_brand_logo', { p_slug: slug });
  if (error || typeof data !== 'string' || !data) return none();
  return new Response(new Uint8Array(Buffer.from(data, 'base64')), { headers: {
    'content-type': 'image/png', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'",
    'cache-control': versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=300' } });
}
export const dynamic = 'force-dynamic';
