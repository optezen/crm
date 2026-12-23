// Automation worker: runs queued/delayed/retrying workflow runs via public.automation_tick (leases and retries live in Postgres; any number of copies may run).
//   SUPABASE_URL=... WORKER_JWT=... SUPABASE_ANON_KEY=...   (or SUPABASE_SERVICE_ROLE_KEY=...)   node worker/automation-worker.mjs [--once]
// On Cloudflare the same tick runs from the Cron handler (cloudflare/worker.ts).
import { start } from './runtime.mjs';
import { automationTick } from '../src/lib/workers/ticks.ts';
const batch = Number(process.env.AUTOMATION_BATCH) || 20;
await start({ name: 'automation', pollMs: Number(process.env.AUTOMATION_POLL_MS) || 5000, tick: db => automationTick(db, batch) });
