# CRM developer handoff

## 1. Repository status

The live CRM is at `crm-optizen.vercel.app`. The deployment has changed since `b991496`. Verify the current revision before rollout. Local work incorporates upstream through `39987b7`. The signed-in workspace was **Shakthi enterprise**. The older `optizen-staging.vercel.app` site showed **whymyads**. Their database mapping still needs verification. The local Vercel project link targets staging, and the CLI account checked during the audit lacked the CRM team. Check the project, team and database before deployment. Never assume a local link points to the live CRM.

### Audit and next checks

- Local browser audit initially passed 27 of 29 checks. The mobile workflow canvas was too narrow and dashboard shortcuts were missing. The pre-merge build passed 29 browser checks and 304 application tests. Rerun after any changes.
- Verify the dashboard's assigned and overdue links, Account workspace selection for a multi-member user, and a mixed-currency deals board after deployment. The forecast separates currencies and covers the latest 200 visible deals. It weights only open amounts. The switcher only lists memberships on the current site.
- Live workflow pending. Use clearly labeled test records in Shakthi enterprise, with no customer contact information. Check active automations before creating a lead. Verify follow-up, conversion, linked deal and closing. Keep customer messages and payments off.
- Confirm the CRM project's public Supabase host before checking migration history, gateway registration and worker heartbeats. The live Connections page reported missing integration encryption, gateway and Meta settings. Staging env files are separate. No hosted migrations or provider configuration changes were made during this audit.

**Migration conflict in upstream 39987b7.** Two files used 0040 and two used 0041. The local chain preserves hosted forms and WhatsApp at those numbers. Notification membership and workspace read policies move unchanged to 0047 and 0048. This ordering passed local provisioning. Check the hosted ledger by name and checksum before applying any SQL. If it already identifies a policy migration at 0040 or 0041, stop and prepare a project-specific reconciliation. Never overwrite ledger rows to force a match.

**Before staging**, check the target's migration history. Upstream owns `0028_blueprints.sql`. The feature branch used the same number for hosted forms, now `0040_hosted_forms.sql`. If the old hosted-form migration was applied, stop and reconcile that database separately. Preserve the recorded checksums.

## 2. The feature we just built: Hosted lead form

A business (tenant) puts a lead-capture form on its website with NO code — an `<iframe>`
snippet — and submissions become CRM leads.

**Trust model (fails closed at every step):**
1. Public page `/f/<publicId>` renders only if the connection has `config.hosted_form = true`. Noindex.
2. Browser POSTs JSON to `/api/public/forms/<publicId>`; no secret in the browser.
3. `src/lib/integrations/hosted-form.ts` gate, in order: config present → `Origin` equals
   `NEXT_PUBLIC_SITE_URL` → JSON ≤ 8 KB object → honeypot empty (bots get fake `{ok:true}`) →
   Cloudflare Turnstile verified server-side → only then the DB with the GATEWAY secret.
4. DB `integration_ingest_public_form` (0040) re-checks everything: gateway secret hash,
   12-field allowlist with caps, dedupe by `submission_id` + advisory lock, rate limits
   (5/min per visitor HMAC, 30/min per form), then shared `integration_submit()` — same path
   as every lead source (contact/lead, attribution, `lead.created` for automations).
5. `integration_public_form_info` returns only `{enabled, business}` to the public page.
6. Visitor IP only HMAC-hashed for rate keys; never stored/logged.
7. `next.config.ts` exempts `/f/:path*` from frame-deny headers; CSP allows only Turnstile
   frames. `src/proxy.ts` excludes `/api/public` and `/f/` from session-refresh middleware.

**Env vars needed on the deployment (all four, else page 404 / API 503 by design):**
`TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `INTEGRATION_GATEWAY_SECRET` (+ register its
hash once: `select public.integration_set_gateway_secret('<same value>');`),
`NEXT_PUBLIC_SITE_URL`. `INTEGRATION_ENCRYPTION_KEY` already required elsewhere.

## 3. Staging checklist

Run `npm run typecheck`, `npm test` and `npm run test:provisioning` locally. Get approval before accessing a hosted database. Follow [the release checklist](RELEASE.md) and [staging inputs](STAGING_OWNER_INPUTS.md).

1. Verify the staging project and backup. For databases managed by the repository script, use `npm run db:plan -- --env-file .env.staging.operator --confirm-ref <staging-ref>`. Planning is read-only. Stop on any ledger or checksum conflict. Review the plan before repeating with `--apply` through 0048. Validate with `npm run db:validate -- --env-file .env.staging.operator --confirm-ref <staging-ref>`.
2. Cloudflare Turnstile widget → site + secret keys.
3. `openssl rand -hex 24` → `INTEGRATION_GATEWAY_SECRET`; register hash in DB:
   `select public.integration_set_gateway_secret('<same value>');`
4. Set env vars on Vercel project `optizen-staging`, then **redeploy**.
5. E2E test: owner → Builder → Connections → Website Forms → create connection → toggle
   **Hosted form** on → open `/f/<publicId>` → submit → lead appears with source `website` + UTM.

## 4. WhatsApp and onboarding

The Connections page includes guided setup for four services. See the [tenant guide](CONNECTIONS_GUIDE.md). WhatsApp Embedded Signup and manual credentials both use migration 0041 to save the sender, settings and encrypted credentials atomically. Local tests use mocked Meta responses. Test with a sandbox account before enabling signup for customers.

Configure the web deployment with `META_APP_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `META_WHATSAPP_CONFIG_ID` (Facebook Login for Business), the site URL and integration keys. Configure the WhatsApp webhook at `/api/webhooks/whatsapp` and subscribe to messages. Verify the app domain, permissions and login configuration. Test registration, reconnect, cancellation, webhook delivery and one approved template with a consenting test contact.

Run preflight against the web, workers and test env files. Local checks found no worker token, Meta or AI configuration. Hosted deployment status remains unverified.

Read [AGENTS.md](../AGENTS.md), [website forms](WEBSITE_FORMS.md) and [pilot readiness](PILOT_READINESS.md) before changing the integration.
