import { redirect } from 'next/navigation';
import { getWorkspaceState } from '../../lib/workspace/service';
import { providerFor } from '../../lib/ai/anthropic';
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

  const blocked =
    s.status === 'no-organization' || s.status === 'ready'
      ? undefined
      : s.status === 'unauthenticated'
        ? 'Sign in before creating a workspace.'
        : s.status === 'unconfigured'
          ? 'Supabase is not configured on this deployment.'
          : 'Could not verify your workspace access. Refresh and try again.';

  return (
    <AiArchitectWizard
      blocked={blocked}
      aiAvailable={Boolean(providerFor())}
      previewOrgName={s.status === 'ready' ? s.config.businessName : undefined}
    />
  );
}

export const dynamic = 'force-dynamic';
