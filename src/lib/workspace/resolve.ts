import { BUILDER_ROLES, type Membership, type Role } from './types.ts';

/**
 * Picks the active organization from the user's own memberships (loaded server-side under RLS).
 * `preferredOrgId` comes from a client cookie and is only a hint: honored iff it matches a membership.
 */
export function resolveMembership(memberships: Membership[], preferredOrgId?: string | null): Membership | null {
  return memberships.find(m => m.organizationId === preferredOrgId) ?? memberships[0] ?? null;
}

export const canBuild = (role: Role) => BUILDER_ROLES.includes(role);

/** Memberships with each business's name, address and logo. A database without migration 0059 has no address or logo yet: it is asked again for the name alone, so the app still opens. */
export async function withoutMissingColumns<R extends { error: { code?: string } | null }>(read: (columns: string) => PromiseLike<R>): Promise<R> {
  const full = await read('organization_id, role, organizations(name, slug, logo_version)');
  return full.error?.code === '42703' ? read('organization_id, role, organizations(name)') : full;
}
