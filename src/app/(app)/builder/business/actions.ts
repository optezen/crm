'use server';
import { revalidatePath } from 'next/cache';
import { getWorkspaceState } from '../../../../lib/workspace/service';
import { canBuild } from '../../../../lib/workspace/resolve';
import { supabaseServer } from '../../../../lib/supabase/server';
import { LOGO_BYTES } from '../../../../lib/workspace/brand';
import type { FormState } from '../../../../components/ui/ActionForm';

// The organization comes from the signed-in user's membership, never from the request; the database checks the role again.
async function call(fn: string, args: Record<string, unknown>, ok: string): Promise<FormState> {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return { error: 'Your session has ended. Please sign in again.' };
  if (!canBuild(s.role)) return { error: 'Only owners and admins can change this.' };
  const { error } = await (await supabaseServer()).rpc(fn, { p_org: s.organizationId, ...args });
  if (error) return { error: ['22023', '42501'].includes(error.code) ? error.message : 'Could not save. Please try again.' };
  revalidatePath('/', 'layout');
  return { ok };
}
export async function saveBusiness(_: FormState, data: FormData): Promise<FormState> {
  return call('brand_save', { p_name: String(data.get('name') ?? '').slice(0, 200), p_slug: String(data.get('slug') ?? '').slice(0, 100) }, 'Saved.');
}
/** `png` is base64 made by the browser from the chosen picture; null removes the logo. */
export async function saveLogo(png: string | null): Promise<FormState> {
  if (png !== null && (typeof png !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(png) || png.length > Math.ceil(LOGO_BYTES / 3) * 4)) return { error: 'That picture could not be used. Try a PNG or JPG.' };
  return call('brand_logo_save', { p_png: png }, png ? 'Logo updated.' : 'Logo removed.');
}
