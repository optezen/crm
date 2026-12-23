// Maintenance worker (the scheduled process): overdue-follow-up notifications, due appointment reminders, uncertain-message detection, housekeeping.
// One run at a time across all copies (advisory lock inside maintenance_tick). Idempotent: running it twice, or after a crash, never duplicates a notification or a reminder.
import { start } from './runtime.mjs';
import { maintenanceTick } from '../src/lib/workers/ticks.ts';
await start({ name: 'maintenance', pollMs: Number(process.env.MAINTENANCE_POLL_MS) || 60000, tick: db => maintenanceTick(db) });
