import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { ApiHub } from '../../../../components/studio/ApiHub';
import { createWebhookAction } from './actions';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { FormDialog } from '../../../../components/ui/FormDialog';

export default async function ApiBuilderPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();

  const [{ data: keys, error: keysError }, { data: webhooks, error: hooksError }] = await Promise.all([
    sb.from('api_keys').select('id, name, key_prefix, active, created_at').eq('organization_id', s.organizationId).order('created_at', { ascending: false }),
    sb.from('outgoing_webhooks').select('id, name, target_url, events, active').eq('organization_id', s.organizationId).order('created_at', { ascending: false }),
  ]);

  if (keysError || hooksError) return <div className="stack"><PageHeader title="API and webhooks" /><div className="notice bad" role="alert"><strong>API keys and webhooks could not be loaded</strong><p>Try again. If it keeps happening, check that every database migration has been applied.</p></div></div>;

  return <div className="stack">
    <PageHeader title="API and webhooks" description="Connect other software to this workspace." />
    <ApiHub
      keys={(keys ?? []) as { id: string; name: string; key_prefix: string; active: boolean; created_at: string }[]}
      webhooks={(webhooks ?? []) as { id: string; name: string; target_url: string; events: string[]; active: boolean }[]}
      addWebhook={<FormDialog label="Add webhook" title="Add webhook" primary={false}><form action={createWebhookAction} className="stack">
        <div className="field"><label htmlFor="wh-name">Name</label><input id="wh-name" name="name" className="input" required /></div>
        <div className="field"><label htmlFor="wh-url">HTTPS address</label><input id="wh-url" name="url" type="url" className="input" placeholder="https://example.com/webhook" required /></div>
        <div><button className="btn primary">Add webhook</button></div></form></FormDialog>}
    />
  </div>;
}
