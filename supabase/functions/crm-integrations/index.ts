import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { handle } from './handler.ts';

Deno.serve(req => handle(req, Deno.env.toObject(), () => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    rpc: (name, args) => db.rpc(name, args),
    credentials: async id => {
      const { error, data } = await db.from('integration_credentials')
        .select('ciphertext').eq('connection_id', id).maybeSingle();
      if (error) throw new Error('Credential lookup failed');
      return data?.ciphertext ?? null;
    },
    fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) }),
  };
}));
