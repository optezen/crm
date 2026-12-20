# Phase 1 validation

Local work on the Optezen CRM, based on revision 7ef8043 and the in-progress lead filters and theme. No hosted database changes.

## Reproduce locally

1. Use Node 24 and the locked dependencies. Run `npm test` and `npm run typecheck`.
2. Run `npm run build` followed by `npm run test:browser`. Windows needs permission to create junctions. If the Playwright-managed Chromium build is missing, set `CHROMIUM_PATH` to an installed Chromium executable. Browser fixtures use synthetic data.
3. Run `npm run test:provisioning`. The expected public table count is 82, excluding the migration ledger. Check all migrations through 0041.
4. Set `PG_LAYOUT=supabase` for the concurrency, security and workers suites. Run `npm run test:concurrency`, `npm run test:security` and `npm run test:workers` separately. Clear the override afterwards.
5. Run `npm run test:perf` on an idle machine. It exercises 20,000 leads, compares search results by role, measures concurrent writes and rehearses snapshot restore and crash recovery on disposable PostgreSQL instances.

## Changes to verify in staging

- The Leads date range uses the workspace appointment timezone, defaulting to UTC. Check a date that spans midnight UTC and a daylight-saving change. End dates include the entire local day.
- Check the home shortcuts for a workspace with appointments, custom modules and billing disabled individually. Check light and dark themes on both phone and desktop.
- Migration 0040 checks notification recipient and membership. Migration 0041 evaluates shared workspace permissions once per statement and retains row-specific scopes. Retest as owner, manager, employee, custom role and removed member before enabling a pilot.
- On this local benchmark the dashboard summary moved from 3,109 ms to 1,509 ms. Unread count moved from 373 ms to 21 ms. The upcoming task query moved from 7 ms to 226 ms against a 300 ms limit. Compare execution plans on staging before increasing pilot size. Local timings are illustrative.
- Follow STAGING.md and PILOT_READINESS.md for hosted migration checks, sign-in, data recovery, worker health and provider sandboxes. Record the deployed revision and results in DEPLOYMENT_RECORD.md. Use a dedicated test environment and synthetic accounts.

The active hosted revision, provider credentials, real customer data and hosted backup state were outside these local checks.
