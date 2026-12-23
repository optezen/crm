// Cloudflare Cron Triggers fire at most once a minute. To keep the 5-second responsiveness of the old always-on workers, each cron invocation runs the
// normal worker loop (src/lib/workers/loop.ts) for a bounded window (default 50 s) and then stops cleanly before the next trigger. Leases live in Postgres,
// so an overlapping run is harmless. Pure and dependency-injected: tested offline.
import { runLoop, newHealth, type LoopDeps, type TickResult, type Health } from './loop.ts';

export type CronWorker = { name: LoopDeps['name']; pollMs: number; tick: () => Promise<TickResult>; once?: boolean };
export type CronDeps = {
  workers: CronWorker[]; windowMs?: number; instance: string; version: string; now: () => number; sleep: (ms: number) => Promise<void>;
  log: (o: Record<string, unknown>) => void; heartbeat: (name: LoopDeps['name'], stats: Record<string, number>, error: string | null) => Promise<void>;
};

/** Runs every worker loop side by side until the window ends. A worker that throws never stops the others. */
export async function runCronWindow(d: CronDeps): Promise<Record<string, Health | { error: string }>> {
  const start = d.now(); const end = start + (d.windowMs ?? 50_000);
  // Never sleep past the end of the window, so the invocation finishes on time.
  const sleep = (ms: number) => d.sleep(Math.max(0, Math.min(ms, end - d.now())));
  const results = await Promise.allSettled(d.workers.map(w => runLoop({
    name: w.name, instance: d.instance, version: d.version, pollMs: w.pollMs, once: w.once, health: newHealth(start), now: d.now, sleep, log: d.log,
    shouldStop: () => d.now() >= end, tick: w.tick, heartbeat: (stats, error) => d.heartbeat(w.name, stats, error),
  })));
  return Object.fromEntries(results.map((r, i) => [d.workers[i].name, r.status === 'fulfilled' ? r.value : { error: String((r.reason as Error)?.message ?? r.reason).slice(0, 200) }]));
}
