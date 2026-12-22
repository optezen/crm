import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { canBuild } from '../../../../../lib/workspace/resolve';
import { signupConfig } from '../../../../../lib/integrations/env';
import { GRAPH_VERSION } from '../../../../../lib/integrations/meta';
import { PageHeader } from '../../../../../components/ui/PageHeader';
import SignupWizard from './SignupWizard';

export default async function Page() {
  const workspace = await getWorkspaceState();
  const config = signupConfig();
  return <main className="stack" style={{ maxWidth: 640, margin: 'auto' }}>
    <PageHeader title="Connect WhatsApp" back={{ href: '/builder/connections', label: 'Connections' }} />
    {workspace.status === 'ready' && canBuild(workspace.role) && config
      ? <SignupWizard {...config} org={workspace.organizationId} version={GRAPH_VERSION} />
      : <p>Ask your administrator to enable WhatsApp signup for this workspace.</p>}
  </main>;
}
