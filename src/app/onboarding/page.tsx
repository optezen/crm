import { redirect } from 'next/navigation';
import { getWorkspaceState } from '../../lib/workspace/service';
import { AiArchitectWizard } from './AiArchitectWizard';

export default async function OnboardingPage() {
  const s = await getWorkspaceState();
  if (s.status === 'ready') redirect('/work');
  const canSave = s.status === 'no-organization';
  return <AiArchitectWizard canSave={canSave} />;
}

export const dynamic = 'force-dynamic';
