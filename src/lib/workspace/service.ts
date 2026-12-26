import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { supabaseConfigured, supabaseServer } from '../supabase/server';
import { resolveMembership, withoutMissingColumns } from './resolve';
import { slugFromHost } from './brand';
import { configFromChoice } from './schema';
import type { Membership, Role, SetupChoice, WorkspaceConfig, WorkspaceState } from './types';

export const ORG_COOKIE = 'bos_org';

type OrgRow = { name: string; slug?: string; logo_version?: string | null };
const memberRows = (db: Awaited<ReturnType<typeof supabaseServer>>, userId: string) => withoutMissingColumns(cols => db.from('organization_members').select(cols).eq('user_id', userId).returns<{ organization_id: string; role: string; organizations: unknown }[]>());
/** PostgREST returns a to-one embed as an object; the generated types call it a list. */
const member = (r: { organization_id: string; role: string; organizations: unknown }): Membership => {
  const o = (Array.isArray(r.organizations) ? r.organizations[0] : r.organizations) as OrgRow | null | undefined;
  return { organizationId: r.organization_id, role: r.role as Role, ...(o && { name: o.name, ...(o.slug && { brand: { slug: o.slug, logo: o.logo_version ?? null } }) }) };
};
/** The name on screen is the business's own current one, not the one its settings were first published with. */
const branded = (m: Membership, config: WorkspaceConfig) => ({ config: m.name ? { ...config, businessName: m.name } : config, brand: m.brand });

/** Single entry point for "who is this user and which workspace do they act in".
 *  Uses fast JWKS getClaims() (local verification) and parallelizes membership + config fetches
 *  so every navigation takes 1 DB round-trip instead of 4 sequential round-trips. */
export const getWorkspaceState = cache(async (): Promise<WorkspaceState> => {
  if (!supabaseConfigured()) return { status: 'unconfigured' };
  const [db, cookieStore] = await Promise.all([supabaseServer(), cookies()]);
  // On myshop.optezen.com, someone who belongs to several businesses gets that one.
  const here = slugFromHost((await headers()).get('host'));
  const ownAddress = (all: Membership[]) => (here ? all.find(m => m.brand?.slug === here)?.organizationId : undefined);

  // Fast local JWT verification via getClaims() when available, falling back to getUser()
  let userId: string | null = null;
  try {
    const claimsRes = await db.auth.getClaims();
    const sub = claimsRes?.data?.claims?.sub;
    if (typeof sub === 'string' && sub) userId = sub;
  } catch {
    // fallback below
  }
  if (!userId) {
    const { data: { user } } = await db.auth.getUser();
    if (!user) return { status: 'unauthenticated' };
    userId = user.id;
  }

  const cookieOrg = cookieStore.get(ORG_COOKIE)?.value;

  // If we already know the active org from cookie, fetch membership AND published config IN PARALLEL
  if (cookieOrg) {
    const [memRes, cfgRes] = await Promise.all([
      memberRows(db, userId),
      db.from('workspace_configuration_versions').select('definition')
        .eq('organization_id', cookieOrg).eq('status', 'published').order('revision', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (memRes.error) return { status: 'error', message: memRes.error.message };
    const memberships: Membership[] = (memRes.data ?? []).map(member);
    const active = resolveMembership(memberships, ownAddress(memberships) ?? cookieOrg);
    if (!active) return { status: 'no-organization', userId };
    if (active.organizationId === cookieOrg && !cfgRes.error && cfgRes.data) {
      return { status: 'ready', userId, organizationId: active.organizationId, role: active.role, ...branded(active, cfgRes.data.definition as WorkspaceConfig) };
    }
    // Cookie pointed to an org the user no longer belongs to — fetch resolved org's config
    const { data: cfg, error: cfgErr } = await db.from('workspace_configuration_versions').select('definition')
      .eq('organization_id', active.organizationId).eq('status', 'published').order('revision', { ascending: false }).limit(1).maybeSingle();
    if (cfgErr) return { status: 'error', message: cfgErr.message };
    if (!cfg) return { status: 'error', message: 'This organization has no published workspace configuration.' };
    return { status: 'ready', userId, organizationId: active.organizationId, role: active.role, ...branded(active, cfg.definition as WorkspaceConfig) };
  }

  const { data, error } = await memberRows(db, userId);
  if (error) return { status: 'error', message: error.message };
  const memberships: Membership[] = (data ?? []).map(member);
  const active = resolveMembership(memberships, ownAddress(memberships));
  if (!active) return { status: 'no-organization', userId };

  const { data: cfg, error: cfgErr } = await db.from('workspace_configuration_versions').select('definition')
    .eq('organization_id', active.organizationId).eq('status', 'published').order('revision', { ascending: false }).limit(1).maybeSingle();
  if (cfgErr) return { status: 'error', message: cfgErr.message };
  if (!cfg) return { status: 'error', message: 'This organization has no published workspace configuration.' };
  return { status: 'ready', userId, organizationId: active.organizationId, role: active.role, ...branded(active, cfg.definition as WorkspaceConfig) };
});

export async function createWorkspace(input: { name: unknown; description: unknown; choice: SetupChoice }): Promise<{ ok: true; organizationId: string } | { ok: false; error: string }> {
  const r = configFromChoice(input, input.choice);
  if (!r.ok) return r;
  if (!supabaseConfigured()) return { ok: false, error: 'Supabase is not configured.' };
  const config = r.value;
  const db = await supabaseServer();
  const { data, error } = await db.rpc('create_workspace', { p_name: config.businessName, p_description: config.description ?? null, p_preset: config.preset ?? null, p_definition: config });
  if (error) return { ok: false, error: error.code === '22023' || error.code === '54000' ? error.message : 'Could not create the workspace. Please try again.' };
  (await cookies()).set(ORG_COOKIE, String(data), { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' });
  return { ok: true, organizationId: String(data) };
}
