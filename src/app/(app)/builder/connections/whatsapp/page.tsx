import { getWorkspaceState } from '../../../../../lib/workspace/service';
import { canBuild } from '../../../../../lib/workspace/resolve';
import { signupConfig } from '../../../../../lib/integrations/env';
import { GRAPH_VERSION } from '../../../../../lib/integrations/meta';
import SignupWizard from './SignupWizard';

export default async function Page() {
  const workspace = await getWorkspaceState();
  const config = signupConfig();
  return <main className="stack" style={{ maxWidth: 640, margin: 'auto' }}>
    <a href="/builder/connections">← Connections</a>
    <h1>Connect WhatsApp</h1>
    {workspace.status === 'ready' && canBuild(workspace.role) && config
      ? <SignupWizard {...config} org={workspace.organizationId} version={GRAPH_VERSION} />
      : <p>Ask your administrator to enable WhatsApp signup for this workspace.</p>}
  </main>;
}
