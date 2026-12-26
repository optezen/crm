import { redirect } from 'next/navigation';
import { getWorkspaceState } from '../../lib/workspace/service';
import { supabaseConfigured, supabaseServer } from '../../lib/supabase/server';
import { VoiceOnboarding } from './VoiceOnboarding';

async function getUserLabel(): Promise<string> {
  if (!supabaseConfigured()) return 'Guest';
  try {
    const db = await supabaseServer();
    const { data } = await db.auth.getUser();
    const u = data.user;
    if (!u) return 'Signed in';
    const metaName =
      typeof u.user_metadata?.full_name === 'string' && u.user_metadata.full_name.trim()
        ? u.user_metadata.full_name.trim()
        : typeof u.user_metadata?.name === 'string' && u.user_metadata.name.trim()
          ? u.user_metadata.name.trim()
          : '';
    if (metaName) return metaName;
    if (u.email) {
      const prefix = u.email.split('@')[0] ?? u.email;
      return prefix.charAt(0).toUpperCase() + prefix.slice(1);
    }
    return 'Signed in';
  } catch {
    return 'Signed in';
  }
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const sp = await searchParams;
  const s = await getWorkspaceState();
  const isPreview = sp.preview === '1';

  if (s.status === 'ready' && !isPreview) redirect('/work');
  if (s.status === 'unauthenticated') redirect('/login?next=/onboarding');

  const userLabel = await getUserLabel();

  if (s.status === 'no-organization') {
    return <VoiceOnboarding userLabel={userLabel} />;
  }

  if (s.status !== 'ready') {
    return (
      <VoiceOnboarding
        userLabel={userLabel}
        blocked={
          s.status === 'unconfigured'
            ? 'Supabase is not configured on this deployment.'
            : 'Could not verify your workspace access. Refresh and try again.'
        }
      />
    );
  }

  return <VoiceOnboarding userLabel={userLabel} previewOrgName={s.config.businessName} />;
}

export const dynamic = 'force-dynamic';
