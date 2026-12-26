import 'server-only';
import { headers } from 'next/headers';
import { anonClient, supabaseReady } from '../integrations/anon';
import { logoUrl, slugFromHost } from './brand';

/** On a business's own address, its name and logo for the sign-in page. Null anywhere else, and whenever it cannot be read: signing in must still work. */
export async function brandFromHost(): Promise<{ name: string; logo?: string } | null> {
  const slug = slugFromHost((await headers()).get('host'));
  if (!slug || !supabaseReady()) return null;
  try {
    const { data } = await anonClient().rpc('public_brand', { p_slug: slug }); const b = data as { name: string; slug: string; logo: string | null } | null;
    return b?.name ? { name: b.name, logo: logoUrl(b) } : null;
  } catch { return null; }
}
