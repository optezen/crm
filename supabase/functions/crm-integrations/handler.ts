import { createHash, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { keyringFromEnv } from '../../../src/lib/integrations/crypto.ts';
import { processLeadEvents, deliverWhatsApp, type WorkerDeps } from '../../../src/lib/integrations/worker.ts';

type Env = Record<string, string | undefined>;
type Backend = Omit<WorkerDeps, 'key'>;

export async function handle(req: Request, env: Env, backend: () => Backend) {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const expected = env.CRM_SCHEDULER_SHA256 ?? '';
  const token = req.headers.get('x-crm-scheduler') ?? '';
  if (!/^[a-f0-9]{64}$/.test(expected) || token.length < 32 ||
      !timingSafeEqual(createHash('sha256').update(token).digest(), Buffer.from(expected, 'hex'))) {
    return new Response(null, { status: 401 });
  }
  try {
    const db = backend();
    const run = async (name: string, args: Record<string, unknown>) => {
      const result = await db.rpc(name, args);
      if (result.error) throw new Error('RPC failed');
      return result.data;
    };
    const meta = env.CRM_META_ENABLED === 'true';
    const outbound = env.CRM_WHATSAPP_ENABLED === 'true';
    const stats: Record<string, unknown> = { meta, outbound };
    stats.statuses = await run('integration_apply_status_events', { p_limit: 100 });
    if (meta || outbound) {
      const deps = { ...db, key: keyringFromEnv(env) };
      if (meta) stats.leads = await processLeadEvents(deps, 1);
      if (outbound) stats.messages = await deliverWhatsApp(deps, 1);
    }
    if (env.CRM_PAYMENTS_ENABLED === 'true') {
      stats.payments = await run('payment_gateway_apply', { p_limit: 50 });
    }
    await run('worker_heartbeat', { p_worker: 'integrations', p_instance: 'supabase-edge',
      p_version: 'v1', p_stats: stats, p_error: null });
    return new Response(null, { status: 204 });
  } catch {
    console.error('CRM integration tick failed');
    return new Response(null, { status: 503 });
  }
}
