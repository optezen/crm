import { defineCloudflareConfig } from '@opennextjs/cloudflare';
// Defaults: no incremental cache (the CRM is dynamic and per-user). Add r2IncrementalCache later if static pages appear.
export default defineCloudflareConfig({});
