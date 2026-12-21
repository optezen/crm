'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '../ui/Card';
import { createApiKeyAction, revokeApiKeyAction, toggleWebhookAction } from '../../app/(app)/builder/api/actions';

export function ApiHub({
  keys,
  webhooks,
  addWebhook,
}: {
  addWebhook: ReactNode;
  keys: { id: string; name: string; key_prefix: string; active: boolean; created_at: string }[];
  webhooks: { id: string; name: string; target_url: string; events: string[]; active: boolean }[];
}) {
  const router = useRouter();
  const [keyName, setKeyName] = useState('');
  const [revealed, setRevealed] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleCreateKey() {
    if (!keyName.trim()) return;
    setErr(null);
    setRevealed(null);
    startTransition(async () => {
      const res = await createApiKeyAction(keyName.trim());
      if (!res.ok) { setErr(res.error); return; }
      setRevealed(res.secret);
      setKeyName('');
      router.refresh();
    });
  }

  return <div className="stack">
    <Card title="API keys" description="The full key is shown once, when you create it.">
      <form className="inline" onSubmit={e => { e.preventDefault(); handleCreateKey(); }}><div className="field"><label htmlFor="key-name">New key name</label><input id="key-name" className="input" value={keyName} onChange={e => setKeyName(e.target.value)} /></div>
        <button className="btn" disabled={isPending || !keyName.trim()}>Create key</button></form>
      {err && <p className="err" role="alert">{err}</p>}
      {revealed && <div className="notice" role="status"><strong>Copy this key now. It will not be shown again.</strong><code style={{ overflowWrap: 'anywhere' }}>{revealed}</code></div>}
      {keys.map(k => <div key={k.id} className="listrow"><div className="row"><strong>{k.name}</strong><code className="muted">{k.key_prefix}…</code><span className={`badge ${k.active ? 'ok' : ''}`}>{k.active ? 'Active' : 'Revoked'}</span></div>
        {k.active && <button type="button" className="btn sm" disabled={isPending} onClick={() => startTransition(async () => { await revokeApiKeyAction(k.id); router.refresh(); })}>Revoke</button>}</div>)}
    </Card>
    <Card title="Webhooks" description="Optezen sends events to these addresses." action={addWebhook}>
      {webhooks.length === 0 ? <p className="muted">No webhooks yet.</p> : webhooks.map(w => <div key={w.id} className="listrow"><div style={{ minWidth: 0 }}><div className="row"><strong>{w.name}</strong><span className={`badge ${w.active ? 'ok' : ''}`}>{w.active ? 'Active' : 'Paused'}</span></div><div className="muted small" style={{ overflowWrap: 'anywhere' }}>{w.target_url}</div><div className="muted small">Events: {w.events.join(', ')}</div></div>
        <button type="button" className="btn sm" disabled={isPending} onClick={() => startTransition(async () => { await toggleWebhookAction(w.id, !w.active); router.refresh(); })}>{w.active ? 'Pause' : 'Turn on'}</button></div>)}
    </Card>
  </div>;
}
