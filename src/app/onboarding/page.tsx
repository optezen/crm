import { redirect } from 'next/navigation';
import { getWorkspaceState } from '../../lib/workspace/service';
import { providerFor } from '../../lib/ai/anthropic';
import { BusinessPrompt } from './BusinessPrompt';
import { AiArchitectWizard } from './AiArchitectWizard';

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
  if (s.status === 'no-organization') return <BusinessPrompt />;
  if (s.status !== 'ready') return <BusinessPrompt blocked={s.status === 'unconfigured'
    ? 'Supabase is not configured on this deployment.'
    : 'Could not verify your workspace access. Refresh and try again.'} />;

  return <AiArchitectWizard aiAvailable={Boolean(providerFor())} previewOrgName={s.config.businessName} />;
}

export const dynamic = 'force-dynamic';
