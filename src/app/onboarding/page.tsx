import { redirect } from 'next/navigation';
import { getWorkspaceState } from '../../lib/workspace/service';
import { providerFor } from '../../lib/ai/anthropic';
import { Wizard } from './Wizard';

export default async function OnboardingPage() {
  const s = await getWorkspaceState();
  if (s.status === 'ready') redirect('/work');
  const blocked = s.status === 'no-organization' ? undefined
    : s.status === 'unauthenticated' ? 'Sign in before creating a workspace.'
      : s.status === 'unconfigured' ? 'Supabase is not configured on this deployment.'
        : 'Could not verify your workspace access. Refresh and try again.';
  return <Wizard blocked={blocked} aiAvailable={s.status === 'no-organization' && Boolean(providerFor())} />;
}

export const dynamic = 'force-dynamic';
