'use server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { canBuild } from '../../../../lib/workspace/resolve';
import { supabaseServer } from '../../../../lib/supabase/server';
import { decryptJson, encryptJson, keyringFromEnv } from '../../../../lib/integrations/crypto';
import { MetaClient, type MetaCreds } from '../../../../lib/integrations/meta';
import { messagingAdapter } from '../../../../lib/integrations/whatsapp';
import { ProviderError } from '../../../../lib/integrations/types';
import { CRM_TARGETS } from '../../../../lib/integrations/types';
import { onboardNumber } from '../../../../lib/integrations/signup-server';
import { validSignup, type Signup } from '../../../../lib/integrations/signup';
import { missingFor, signupConfig } from '../../../../lib/integrations/env';
import { observedFields } from '../../../../lib/integrations/service';
import { handleFormSubmission } from '../../../../lib/integrations/forms';
import { anonClient } from '../../../../lib/integrations/anon';

type Db = Awaited<ReturnType<typeof supabaseServer>>;
export type HubResult<T = Record<string, never>> = ({ ok: true; message: string } & T) | { ok: false; error: string };
const UUID = /^[0-9a-f-]{36}$/i;
// Organization and role come from the signed-in user's membership, never from the request; the database re-checks the role on every call.
async function ctx(): Promise<{ error: string } | { org: string; db: Db }> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { error: 'Your session has ended. Please sign in again.' };
  if (!canBuild(s.role)) return { error: 'Only owners and admins can manage connections.' };
  return { org: s.organizationId, db: await supabaseServer() };
}
const msg = (e: { code?: string; message: string }) => (['22023', '23505', '42501', 'P0002'].includes(e.code ?? '') ? e.message : 'Something went wrong. Please try again.');
const done = <T extends object>(message: string, extra?: T): HubResult<T> => { revalidatePath('/builder/connections'); return { ok: true, message, ...(extra ?? {}) } as HubResult<T>; };
async function siteUrl() { const h = await headers(); return process.env.NEXT_PUBLIC_SITE_URL || `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`; }

export async function createFormConnectionAction(name: string): Promise<HubResult<{ id: string; webhookUrl: string; secret: string }>> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error };
  const r = await c.db.rpc('integration_create_connection', { p_org: c.org, p_provider: 'website_forms', p_name: name, p_config: {} });
  if (r.error) return { ok: false, error: msg(r.error) };
  const v = r.data as { id: string; public_id: string; secret: string };
  return done('API key created.', { id: v.id, secret: v.secret, webhookUrl: `${await siteUrl()}/api/webhooks/forms/${v.public_id}` });
}
export async function rotateSecretAction(id: string): Promise<HubResult<{ secret: string }>> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error }; if (!UUID.test(id)) return { ok: false, error: 'Connection not found.' };
  const r = await c.db.rpc('integration_rotate_secret', { p_org: c.org, p_conn: id });
  return r.error ? { ok: false, error: msg(r.error) } : done('New API key created. The old one stopped working.', { secret: (r.data as { secret: string }).secret });
}
/** Sends one real enquiry through the same code the public address runs, using the key the person just created. */
export async function testFormAction(id: string, key: string): Promise<HubResult<{ leadId?: string }>> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error }; if (!UUID.test(id) || typeof key !== 'string' || !key || key.length > 300) return { ok: false, error: 'Create a new key and try again.' };
  const conn = await c.db.from('integration_connections').select('public_id').eq('id', id).eq('organization_id', c.org).eq('provider', 'website_forms').maybeSingle();
  if (!conn.data) return { ok: false, error: 'Connection not found.' };
  const stamp = Date.now();
  const req = new Request('https://optezen.invalid/form', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'idempotency-key': `test-${stamp}` }, body: JSON.stringify({ name: 'Test enquiry', email: `test-${stamp}@example.com`, message: 'Test from the Connect your website page. You can delete this lead.' }) });
  const db = anonClient(), res = await handleFormSubmission(req, conn.data.public_id as string, args => db.rpc('integration_ingest_form', args));
  const body = await res.json() as { ok: boolean; lead_id?: string; error?: string };
  revalidatePath('/work/leads');
  return body.ok ? done('It works. The test enquiry is in Leads.', { leadId: body.lead_id }) : { ok: false, error: res.status === 401 ? 'This key no longer works. Create a new one.' : body.error ?? 'The test did not arrive. Try again.' };
}
export async function disconnectAction(id: string): Promise<HubResult> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error }; if (!UUID.test(id)) return { ok: false, error: 'Connection not found.' };
  // best effort: stop Meta from sending page events to us before the credentials are deleted
  const key = process.env.INTEGRATION_ENCRYPTION_KEY;
  const conn = await c.db.from('integration_connections').select('provider').eq('id', id).eq('organization_id', c.org).maybeSingle();
  if (conn.data?.provider === 'meta_lead_ads' && key) {
    try {
      const cred = (await c.db.rpc('integration_read_credentials', { p_org: c.org, p_conn: id })).data as { ciphertext: string } | null;
      const assets = (await c.db.from('integration_assets').select('external_id').eq('connection_id', id).eq('selected', true)).data ?? [];
      if (cred) { const creds = decryptJson<MetaCreds>(cred.ciphertext, keyringFromEnv(process.env)); for (const a of assets) { const t = creds.pages[a.external_id]; if (t) await new MetaClient(fetch).unsubscribePage(a.external_id, t).catch(() => {}); } }
    } catch { /* credentials unreadable: still disconnect locally */ }
  }
  const r = await c.db.rpc('integration_disconnect', { p_org: c.org, p_conn: id });
  return r.error ? { ok: false, error: msg(r.error) } : done('Disconnected. New events are no longer accepted; history is kept.');
}
export async function saveMappingsAction(id: string, mappings: { external_field: string; target: string }[]): Promise<HubResult> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error }; if (!UUID.test(id)) return { ok: false, error: 'Connection not found.' };
  const clean = (Array.isArray(mappings) ? mappings : []).filter(m => m && typeof m.external_field === 'string' && (CRM_TARGETS as readonly string[]).includes(m.target)).slice(0, 60).map(m => ({ external_field: m.external_field.trim(), target: m.target }));
  const r = await c.db.rpc('integration_save_mappings', { p_org: c.org, p_conn: id, p_mappings: clean });
  return r.error ? { ok: false, error: msg(r.error) } : done('Field mapping saved. It applies to new submissions.');
}
export async function setRateLimitAction(id: string, perMinute: number): Promise<HubResult> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error }; if (!UUID.test(id)) return { ok: false, error: 'Connection not found.' };
  const r = await c.db.rpc('integration_set_config', { p_org: c.org, p_conn: id, p_config: { rate_limit_per_min: Math.trunc(Number(perMinute)) } });
  return r.error ? { ok: false, error: msg(r.error) } : done('Rate limit saved.');
}
export async function setAllowQueryKeyAction(id: string, allow: boolean): Promise<HubResult> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error }; if (!UUID.test(id)) return { ok: false, error: 'Connection not found.' };
  const r = await c.db.rpc('integration_set_config', { p_org: c.org, p_conn: id, p_config: { allow_query_key: allow === true } });
  return r.error ? { ok: false, error: msg(r.error) } : done(allow ? 'URL credentials enabled. Rotate the secret regularly and never share the URL.' : 'URL credentials disabled. Only the Authorization header is accepted.');
}
export async function setHostedFormAction(id: string, on: boolean): Promise<HubResult> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error }; if (!UUID.test(id)) return { ok: false, error: 'Connection not found.' };
  if (on === true && missingFor('hostedform').length) return { ok: false, error: 'The hosted form is not available until the platform operator finishes its setup.' };
  const r = await c.db.rpc('integration_set_config', { p_org: c.org, p_conn: id, p_config: { hosted_form: on === true } });
  return r.error ? { ok: false, error: msg(r.error) } : done(on ? 'Hosted form is on. Anyone with the link can send you a lead.' : 'Hosted form is off. The link no longer works.');
}
export async function loadObservedFieldsAction(id: string): Promise<string[]> {
  const c = await ctx(); if ('error' in c || !UUID.test(id)) return []; return observedFields(c.db, c.org, id);
}

/** Select / deselect a Meta Page. Selecting subscribes the Page to lead events; if Meta refuses, the selection is rolled back. */
export async function selectMetaPageAction(connId: string, assetId: string, selected: boolean): Promise<HubResult> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error }; if (!UUID.test(connId) || !UUID.test(assetId)) return { ok: false, error: 'Not found.' };
  if (missingFor('meta').length) return { ok: false, error: 'Meta is not configured on this deployment.' };
  const key = keyringFromEnv(process.env);
  const sel = await c.db.rpc('integration_select_asset', { p_org: c.org, p_conn: connId, p_asset: assetId, p_selected: selected });
  if (sel.error) return { ok: false, error: msg(sel.error) };
  const asset = (await c.db.from('integration_assets').select('external_id').eq('id', assetId).eq('connection_id', connId).single()).data;
  const cred = (await c.db.rpc('integration_read_credentials', { p_org: c.org, p_conn: connId })).data as { ciphertext: string } | null;
  try {
    if (!asset || !cred) throw new ProviderError('Meta credentials are missing. Reconnect Meta.', 'auth');
    const token = decryptJson<MetaCreds>(cred.ciphertext, key).pages[asset.external_id]; if (!token) throw new ProviderError('No access token for this Page. Reconnect Meta.', 'auth');
    const client = new MetaClient(fetch); if (selected) await client.subscribePage(asset.external_id, token); else await client.unsubscribePage(asset.external_id, token).catch(() => {});
  } catch (e) {
    await c.db.rpc('integration_select_asset', { p_org: c.org, p_conn: connId, p_asset: assetId, p_selected: !selected });
    const m = e instanceof ProviderError ? e.message : 'Could not reach Meta.';
    await c.db.rpc('integration_set_status', { p_org: c.org, p_conn: connId, p_status: e instanceof ProviderError && e.kind === 'auth' ? 'expired' : 'error', p_error: m });
    return { ok: false, error: m };
  }
  const any = ((await c.db.from('integration_assets').select('id').eq('connection_id', connId).eq('selected', true)).data ?? []).length > 0;
  await c.db.rpc('integration_set_status', { p_org: c.org, p_conn: connId, p_status: any ? 'connected' : 'setup_required', p_error: null });
  return done(selected ? 'Page connected. New leads from its forms will arrive through Meta webhooks.' : 'Page disconnected.');
}

export type WhatsAppForm = { provider: string; accessToken?: string; phoneNumberId?: string; apiKey?: string; templateName: string; templateLanguage: string; defaultCountryCode?: string; confirmUnverified?: boolean };
/** Saves WhatsApp credentials (encrypted) and verifies them where the provider allows. Nothing is sent. */
export async function saveWhatsAppAction(f: WhatsAppForm): Promise<HubResult> {
  const c = await ctx(); if ('error' in c) return { ok: false, error: c.error };
  return persistWhatsApp(c, f);
}

export async function finishSignup(org: string, input: Signup): Promise<HubResult> {
  const c = await ctx();
  if ('error' in c) return { ok: false, error: c.error };
  const config = signupConfig();
  if (org !== c.org || !config || !validSignup(input))
    return { ok: false, error: 'Check your workspace and signup details, then try again.' };
  try {
    const accessToken = await onboardNumber(input, config.appId, process.env.META_APP_SECRET!);
    const result = await persistWhatsApp(c, {
      provider: 'meta_cloud', accessToken, phoneNumberId: input.phone,
      templateName: input.template, templateLanguage: input.language, defaultCountryCode: input.country
    });
    if (result.ok) return result;
  } catch { /* Provider responses and codes must stay private. */ }
  return { ok: false, error: 'Setup incomplete. Check your number, PIN, permissions and approved template in Meta before retrying. Registration may already have completed.' };
}

async function persistWhatsApp(c: { org: string; db: Db }, f: WhatsAppForm): Promise<HubResult> {
  const missing = missingFor('whatsapp'); if (missing.length) return { ok: false, error: `WhatsApp is not configured on this deployment: ${missing.join(', ')}.` };
  if (f.provider !== 'meta_cloud' && f.provider !== 'interakt') return { ok: false, error: 'Choose Meta Cloud API or Interakt.' };
  const key = keyringFromEnv(process.env);
  const meta = f.provider === 'meta_cloud';
  const phone = f.phoneNumberId?.trim() ?? '';
  const secret = meta ? { access_token: f.accessToken?.trim(), phone_number_id: phone } : { api_key: f.apiKey?.trim() };
  if (!Object.values(secret).every(Boolean) || (meta && !/^\d{5,30}$/.test(phone)))
    return { ok: false, error: meta ? 'Enter an access token and a valid phone number ID.' : 'Enter the Interakt API key.' };
  let display = 'Interakt';
  if (meta) {
    try { display = (await messagingAdapter('meta_cloud', fetch).verify(secret)).displayName; }
    catch { return { ok: false, error: 'Could not verify the number. Check your Meta credentials and try again.' }; }
  }
  const enable = meta || f.confirmUnverified === true;
  const result = await c.db.rpc('integration_connect_whatsapp', {
    p_org: c.org, p_ciphertext: encryptJson(secret, key), p_version: key.version, p_display: display, p_enable: enable,
    p_config: {
      provider: f.provider, template_name: f.templateName.trim(), template_language: f.templateLanguage.trim(),
      ...(meta && { phone_number_id: phone }),
      ...(f.defaultCountryCode?.trim() && { default_country_code: f.defaultCountryCode.trim() })
    }
  });
  if (result.error) return { ok: false, error: msg(result.error) };
  if (!enable) return done('Saved. Confirm the Interakt key to enable sending.');
  return done(meta ? `Verified: ${display}.` : 'Interakt enabled. The first send will test the key.');
}
