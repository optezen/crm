import { getWorkspaceState } from '../../../../lib/workspace/service';
import { supabaseServer } from '../../../../lib/supabase/server';
import { Card } from '../../../../components/ui/Card';
import { ApiHub } from '../../../../components/studio/ApiHub';
import { createWebhookAction } from './actions';

export default async function ApiBuilderPage() {
  const s = await getWorkspaceState();
  if (s.status !== 'ready') return null;
  const sb = await supabaseServer();

  const [{ data: keys }, { data: webhooks }] = await Promise.all([
    sb.from('api_keys').select('id, name, key_prefix, active, created_at').eq('organization_id', s.organizationId).order('created_at', { ascending: false }),
    sb.from('outgoing_webhooks').select('id, name, target_url, events, active').eq('organization_id', s.organizationId).order('created_at', { ascending: false }),
  ]);

  return (
    <div className="stack">
      <div className="top">
        <div>
          <span className="eyebrow">Optezen Developer Hub</span>
          <h1>API Keys & Outgoing Webhooks</h1>
          <p className="muted">Connect Optezen to external apps with scoped API keys and real-time HTTPS webhooks.</p>
        </div>
      </div>

      <ApiHub
        keys={(keys ?? []) as { id: string; name: string; key_prefix: string; active: boolean; created_at: string }[]}
        webhooks={(webhooks ?? []) as { id: string; name: string; target_url: string; events: string[]; active: boolean }[]}
      />

      <Card title="+ Register Outgoing Webhook">
        <form action={createWebhookAction} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input name="name" className="input" placeholder="Webhook name *" required style={{ flex: 1, minWidth: 160 }} />
          <input name="url" type="url" className="input" placeholder="https://example.com/webhook *" required style={{ flex: 2, minWidth: 240 }} />
          <button type="submit" className="btn primary">Add Webhook</button>
        </form>
      </Card>
    </div>
  );
}
