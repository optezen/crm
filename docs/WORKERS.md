# Background workers: setup, credentials, scaling, deployment, recovery

## Supabase deployment

The CRM can run without a separate worker host. Vercel serves the app. Supabase Cron runs automation every five seconds and maintenance every minute. A third job calls the crm-integrations Edge Function every minute via pg_net. Schedules affect every organization in the database. Do not also start the standalone workers below, especially when outbound delivery must stay disabled.

1. Confirm the project against the production Vercel URL setting. Set REF to that project ID explicitly. The local CLI link may point elsewhere.
2. For initial setup only, create two named Vault secrets in that project. Replace PROJECT_REF with the verified ID. Keep the plaintext token inside Vault. Only the digest goes into the Edge environment.

```sql
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'crm_scheduler_token');
select vault.create_secret('https://PROJECT_REF.supabase.co','crm_scheduler_url');
select encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex') as fingerprint
from vault.decrypted_secrets where name='crm_scheduler_token';
```

3. Set CRM_SCHEDULER_SHA256 to that fingerprint in Supabase Edge Function secrets. The function checks the x-crm-scheduler token itself before creating the privileged client. Leave CRM_WHATSAPP_ENABLED, CRM_META_ENABLED and CRM_PAYMENTS_ENABLED unset for status processing only. Only enable each after separate approval and configuration. Meta and WhatsApp need the same encryption keyring as the app. Each enabled provider claims one item per minute. Review queued items before enabling delivery, as maintenance and automations can queue messages while delivery is off.
4. Test and deploy from the repository root with the Supabase v3 CLI. The final command starts all jobs.

```sh
PG_LAYOUT=supabase node --test tests/scheduled-workers.test.mjs tests/concurrency/scheduled.test.mjs
deno check --no-lock --node-modules-dir=none supabase/functions/crm-integrations/index.ts
supabase functions deploy crm-integrations --remote="$REF" --no-verify-jwt --use-api
supabase db query --remote="$REF" --file supabase/operations/workers.sql
```

Check Builder → Operations after one minute. All three heartbeats should be under two minutes old. Check cron.job_run_details for SQL failures. A successful pg_net enqueue alone does not verify delivery. Confirm HTTP 204 in net._http_response and a fresh integrations heartbeat. Monitor cron history size and Edge usage.

To stop future ticks, run `supabase db query --remote="$REF" --file supabase/operations/stop-workers.sql` as the scheduling user. In-flight work can finish. Reapply workers.sql to resume. This leaves the function and Vault configuration intact.

## Standalone worker alternative

## What runs, and why it is separate
The web app (Vercel) answers requests. Three small always-on processes do the work that must not depend on a visitor:

| Process | File | Poll | Does |
|---|---|---|---|
| `automation` | `worker/automation-worker.mjs` | 5 s | runs automation workflows (`automation_tick`): steps, waits, retries, dead-letter |
| `integrations` | `worker/integration-worker.mjs` | 5 s | fetches Meta leads, sends approved WhatsApp templates, applies delivery statuses, applies verified gateway payments |
| `maintenance` | `worker/maintenance-worker.mjs` | 60 s | overdue follow-up notifications (once per task per day), appointment reminders, flags uncertain sends, purges old payloads/logs |

All three are **stateless**. All queue state, leases, retries and counters live in Postgres, so any process can be killed and restarted at any moment. `maintenance_tick` runs under an advisory lock, so extra copies simply do nothing.

## Delivery guarantees (what a restart can and cannot do)
- **Automation runs, incoming leads, status events:** leased and retried with backoff; every effect is idempotent (unique keys), so a crash re-runs safely. After the maximum attempts an item is *dead-lettered* and shown in Builder → Operations → *Needs a person*.
- **WhatsApp sends are at-most-once.** A message the worker claimed but never finished is **never re-sent automatically**, because the provider may already have delivered it. It is marked *Delivery uncertain*. If the provider later reports that message (delivery webhooks echo our request id in `biz_opaque_callback_data`), it is reconciled automatically. Otherwise an administrator decides to *Send again*. Duplicate sends cost customer trust; a delayed message does not.
- **Reminders** are rows in `appointment_reminders` (unique per appointment, time, offset and audience). Rescheduling cancels pending rows and creates new ones; a row that was sent is never sent again.
- **Payments:** an event is stored once and applied through the same function manual payments use; a held payment is never forced.

## Credentials (least privilege)
| Secret | Where | Notes |
|---|---|---|
| `SUPABASE_URL` | workers | project URL |
| `SUPABASE_ANON_KEY` | workers | public key; only identifies the project |
| `WORKER_JWT` | workers | long-lived token for the restricted Postgres role `optizen_worker`. It can call the worker functions and read **encrypted** credential blobs; it cannot read tables, bypass row security or touch other data |
| `INTEGRATION_ENCRYPTION_KEY` | workers **and** web app | 32 random bytes, base64 (`openssl rand -base64 32`). Decrypts provider tokens in memory. Losing it means every provider connection must be reconnected; rotating it needs a re-encrypt step (not yet scripted) |
| `SUPABASE_SERVICE_ROLE_KEY` | **not needed.** Works as a fallback (logged as a warning), never set on the web app |

Mint the token once, on an operator machine (never in CI logs):
```bash
SUPABASE_JWT_SECRET='<project JWT secret>' node worker/mint-worker-token.mjs 365   # valid 365 days
```
**Renewal (tested):** workers report `token_days_left` in every heartbeat; Builder → Operations warns below 30 days. Mint the new token while the old one is still valid, then either write it to the file named by `WORKER_JWT_FILE` (re-read on every request: **no restart**) or `fly secrets set WORKER_JWT=…` (rolling restart). The old token simply expires. An expired or forged token makes the worker exit (`--once`) or retry with backoff and stop reporting; it is never logged. Revoke early by rotating the project JWT secret (signs everyone out: schedule it).
**Encryption-key rotation (tested):** `docs/KEY_ROTATION.md` (`worker/rekey-credentials.mjs`).

## Deploy on Fly.io
Prerequisite: migrations through `0020` are applied to the target Supabase project (see SUPABASE_SETUP.md).
```bash
fly apps create optizen-workers                                   # once; name is in fly.worker.toml
fly secrets set -c fly.worker.toml SUPABASE_URL=... SUPABASE_ANON_KEY=... WORKER_JWT=... INTEGRATION_ENCRYPTION_KEY=...
fly deploy -c fly.worker.toml --build-only                        # review the image first
fly deploy -c fly.worker.toml
fly scale count automation=1 integrations=1 maintenance=1 -c fly.worker.toml
```
Each process listens on `:8080/healthz`; it answers 503 when it has not completed a tick recently or has failed 8 times in a row, and Fly restarts it. Optional tuning: `AUTOMATION_POLL_MS`, `INTEGRATION_POLL_MS`, `MAINTENANCE_POLL_MS`, `AUTOMATION_BATCH`.

Any container host works (`docker build -f worker/Dockerfile .`, then run with a different command per process). `node worker/<name>-worker.mjs --once` runs a single tick and exits, which suits a cron-style host.

## Scaling
One copy of each is enough for a pilot. `automation` and `integrations` may run several copies: rows are claimed with `FOR UPDATE SKIP LOCKED`, so copies never take the same item. Scale `integrations` first if WhatsApp or Meta backlog grows while workers are healthy (the provider is rate limiting: check Operations before adding copies). Keep `maintenance` at 1 (more is harmless, not useful). Throughput limits to know: WhatsApp Cloud API per-number throughput, Meta Graph rate limits, Supabase connection limits (each worker uses short requests, not long-lived connections).

## Health and monitoring
- **Builder → Operations** (owners/admins): each worker's heartbeat (a worker is *Not reporting* after 2 minutes), queue backlog and oldest due automation run, dead-lettered items with a Retry button, uncertain WhatsApp sends, connection status and recent secret-free errors.
- Heartbeats carry counters and an error **class** only (never data). Logs are JSON lines; they contain ids and error classes, no message text, phone numbers or tokens.
- External monitoring: `GET /api/health/workers` with `Authorization: Bearer $OPS_HEALTH_TOKEN` returns 200 only while automation, integrations and maintenance all have a fresh heartbeat (503 names the stale or missing one): point an uptime monitor at it. Also keep the Fly `/healthz` checks. The Operations page cannot warn you if the whole database is unreachable.

## Failure recovery runbook
| Situation | What happens | What you do |
|---|---|---|
| Worker crashes / is redeployed | work is leased; leases expire; items are retried. WhatsApp sends in flight become *Delivery uncertain*. | Nothing for automations/leads. Review *Delivery uncertain* messages in Operations; check the customer chat, then *Send again* only if it was not delivered |
| All workers down | queues grow; nothing is lost. Overdue alerts and reminders resume on return (a reminder that is late is still sent while the appointment has not started; once it has started the reminder is skipped with that reason) | restart workers; confirm heartbeats in Operations |
| `WORKER_JWT` expired/invalid | workers fail every tick; heartbeats stop (the heartbeat uses the same token) | mint a new token, `fly secrets set WORKER_JWT=...` |
| Meta token expired/revoked, Page access lost | the connection turns *Expired*/*Error*; lead events fail non-retryably | Connections → reconnect Meta and re-select the Page; Operations → *Needs a person* → Retry each failed lead |
| WhatsApp template rejected/unapproved (132001), quota or restriction | message fails with the provider's reason | fix the template in Meta Business Manager, then *Send again* |
| Customer sent STOP / error 131050 | the customer is recorded as opted out; nothing further is sent | none; consent can only be re-granted by a person with a recorded source |
| Payment held | nothing is posted; reason shown | fix the cause (wrong invoice, currency, over-payment), then Retry; or record it manually |
| Bad deploy | `fly releases` then `fly deploy --image <previous>` | the database functions are backwards compatible within a task's migrations |
| Duplicate suspected | idempotency keys, unique indexes and at-most-once sends prevent it by design | check `outbound_message_log` (Operations → Recent WhatsApp activity) |

## Data retention
Processed webhook payloads are purged after 30 days, worker heartbeats after 7, the AI request log after 2, and the outbound message log (no message text, no numbers) after 180 days, by `maintenance_tick`.

## How these processes are tested
`npm run test:workers` starts the **real** `worker/*.mjs` processes against a real PostgreSQL server through a JWT-verifying REST stand-in: startup, `/healthz`, heartbeats, work done by each process, a hard kill of the automation worker in the middle of 40 runs followed by a restart (exactly 40 runs and 40 tasks, none duplicated), forged/expired/wrong-role tokens, token renewal without restart, the service-role fallback warning, a stopped worker flagged as stale, and the uptime endpoint. Retry back-off, dead-lettering and at-most-once delivery are covered by `tests/reliability.test.mjs`.
