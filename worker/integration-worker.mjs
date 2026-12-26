// Integration worker: fetches Meta leads for received webhook events, sends consented WhatsApp template messages (at most once), applies delivery statuses.
// Needs INTEGRATION_ENCRYPTION_KEY to decrypt provider credentials. Requires Node >= 22.18 (shared TypeScript adapters).
import { start } from './runtime.mjs';
import { integrationsTick } from '../src/lib/workers/ticks.ts';
import { keyringFromEnv } from '../src/lib/integrations/crypto.ts';
let key; try { key = keyringFromEnv(process.env); } catch (e) { console.error(e.message); process.exit(1); }
await start({ name: 'integrations', pollMs: Number(process.env.INTEGRATION_POLL_MS) || 5000, tick: db => integrationsTick(db, key) });
