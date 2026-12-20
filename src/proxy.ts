import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Refreshes the Supabase session cookie ONLY when a session cookie exists and is close to expiring,
// avoiding an extra 300-500ms Auth network round-trip on every single navigation click.
export async function proxy(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next();

  // Skip Supabase Auth round-trip when there is no auth cookie at all (public pages)
  const hasAuthCookie = req.cookies.getAll().some((c) => c.name.includes('-auth-token'));
  if (!hasAuthCookie) return NextResponse.next();

  let res = NextResponse.next({ request: req });
  const db = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(c => req.cookies.set(c.name, c.value));
        res = NextResponse.next({ request: req });
        list.forEach(c => res.cookies.set(c.name, c.value, c.options));
        Object.entries(headers).forEach(([k, v]) => res.headers.set(k, v));
      },
    },
  });

  // Read local session cookie first (0ms); only hit Supabase Auth network when token expires within 5 min
  const { data: { session } } = await db.auth.getSession();
  if (session?.expires_at && session.expires_at * 1000 - Date.now() > 5 * 60 * 1000) {
    return res;
  }
  await db.auth.getUser();
  return res;
}

// webhooks and the public lead form carry their own credentials and have no session, so they skip the session refresh
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|api/webhooks|api/health|api/public|f/).*)'] };
