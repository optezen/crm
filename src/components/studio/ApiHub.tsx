'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createApiKeyAction, revokeApiKeyAction, toggleWebhookAction } from '../../app/(app)/builder/api/actions';

export function ApiHub({
  keys,
  webhooks,
}: {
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

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card stack">
        <h2 style={{ margin: 0, fontSize: 16 }}>API Keys</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Generate hashed API keys for external integrations. The full secret is shown once on creation.
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input
            className="input"
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="Key name (e.g. Zapier Production)"
            style={{ flex: 1, minWidth: 220 }}
          />
          <button type="button" className="btn primary" disabled={isPending || !keyName.trim()} onClick={handleCreateKey}>
            + Generate API Key
          </button>
        </div>
        {err && <div className="notice" role="alert">{err}</div>}
        {revealed && (
          <div className="notice" role="status">
            <strong>Copy your API key now (shown once):</strong>
            <div style={{ marginTop: 6, wordBreak: 'break-all', fontFamily: 'monospace', fontSize: 13 }}>{revealed}</div>
          </div>
        )}
        {keys.length > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            {keys.map((k) => (
              <div key={k.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                <div>
                  <strong>{k.name}</strong> · <code>{k.key_prefix}…</code>
                </div>
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <span className={`badge ${k.active ? 'done' : 'late'}`}>{k.active ? 'Active' : 'Revoked'}</span>
                  {k.active && (
                    <button
                      type="button"
                      className="btn"
                      disabled={isPending}
                      onClick={() => startTransition(async () => { await revokeApiKeyAction(k.id); router.refresh(); })}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0, fontSize: 16 }}>Outgoing Webhooks ({webhooks.length})</h2>
        {webhooks.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>No webhooks registered yet. Add an HTTPS endpoint below.</p>
        ) : (
          webhooks.map((w) => (
            <div key={w.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <div>
                <strong>{w.name}</strong>
                <div className="muted" style={{ fontSize: 12 }}>{w.target_url} · {w.events.join(', ')}</div>
              </div>
              <button
                type="button"
                className="btn"
                disabled={isPending}
                onClick={() => startTransition(async () => { await toggleWebhookAction(w.id, !w.active); router.refresh(); })}
              >
                {w.active ? 'Pause' : 'Enable'}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
